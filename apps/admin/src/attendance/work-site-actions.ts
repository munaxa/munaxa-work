'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, segment, text } from '../shell/form-data';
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

export const setSiteRule = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'PUT',
    `/attendance/work-sites/people/${segment(form, 'employmentId')}`,
    ruleBody(text(form, 'choice')),
  );
  return finish(outcome, backOf(form), 'admin.result.siteRuleSet');
};
