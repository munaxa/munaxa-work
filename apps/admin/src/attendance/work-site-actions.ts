'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, many, optionalNumber, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * Setting up where people may clock in (ADR-0084), as the signed-in person. Every write is
 * Attendance's own command behind `attendance.policy.manage`; the API checks each body, so nothing
 * here decides what a valid site is.
 */

const place = (form: FormData) => ({
  name: text(form, 'name'),
  latitude: optionalNumber(form, 'latitude'),
  longitude: optionalNumber(form, 'longitude'),
  radiusMetres: optionalNumber(form, 'radiusMetres'),
});

export const addWorkSite = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/attendance/work-sites', place(form));
  return finish(outcome, backOf(form), 'admin.result.workSiteAdded');
};

export const changeWorkSite = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('PUT', `/attendance/work-sites/${segment(form, 'siteId')}`, {
    ...place(form),
    active: form.get('active') === 'on',
    expectedVersion: optionalNumber(form, 'expectedVersion'),
  });
  return finish(outcome, backOf(form), 'admin.result.workSiteChanged');
};

export const removeWorkSite = async (form: FormData): Promise<void> => {
  const version = String(optionalNumber(form, 'expectedVersion') ?? 0);
  const outcome = await apiSend(
    'DELETE',
    `/attendance/work-sites/${segment(form, 'siteId')}?expectedVersion=${encodeURIComponent(version)}`,
  );
  return finish(outcome, backOf(form), 'admin.result.workSiteRemoved');
};

/** The choice arrives as `any`, `remote` or `site:<siteId>`, one select for all three. */
const ruleBody = (raw: string): { readonly choice: string; readonly siteId?: string } =>
  raw.startsWith('site:') ? { choice: 'site', siteId: raw.slice('site:'.length) } : { choice: raw };

/** At most this many people in one save, so one form cannot fan out without end. */
const MAX_PEOPLE = 500;

/**
 * Sets one rule for every person ticked (owner ask 6 Dec 2026: several at once). Each is the same
 * Attendance command as before, one person at a time, stopping at the first refusal so the screen
 * says what went wrong; the people before it keep their new rule.
 */
export const setSiteRule = async (form: FormData): Promise<void> => {
  const people = [...new Set(many(form, 'employmentId'))].slice(0, MAX_PEOPLE);
  const body = ruleBody(text(form, 'choice'));
  let outcome: WriteOutcome = { kind: 'failed', status: 422 };
  for (const employmentId of people) {
    outcome = await apiSend(
      'PUT',
      `/attendance/work-sites/people/${encodeURIComponent(employmentId)}`,
      body,
    );
    if (outcome.kind !== 'ok') break;
  }
  return finish(outcome, backOf(form), 'admin.result.siteRuleSet');
};
