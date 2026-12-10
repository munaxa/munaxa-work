'use server';

import { redirect } from 'next/navigation';

import { apiGet, apiPost, type ApiOutcome } from '../shell/api';
import { instantIn } from '../attendance/time';
import type { OwnAttendance } from '../attendance/views';

/**
 * Asking HR to fix a missed punch, and taking the request back (owner, 10 Dec 2026). The form
 * names no employee: the API takes the reader's own. Nothing changes until HR approves.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The refusals this page has its own words for; anything else is shown generally. */
const KNOWN = new Set([
  'own_request_too_old',
  'own_request_in_future',
  'own_request_already_open',
  'own_request_monthly_limit',
  'correction_time_outside_day',
  'day_locked',
  'employment_not_in_force',
  'correction_already_decided',
]);

const text = (form: FormData, name: string): string => {
  const value = form.get(name);

  return typeof value === 'string' ? value.trim() : '';
};

const back: (language: string, notice: string, reason?: string) => never = (
  language,
  notice,
  reason,
) =>
  redirect(
    `/attendance/requests?lang=${language === 'ar' ? 'ar' : 'en'}&notice=${notice}${
      reason === undefined ? '' : `&reason=${encodeURIComponent(reason)}`
    }#fix-requests`,
  );

const reasonOf = (outcome: Exclude<ApiOutcome<unknown>, { readonly kind: 'ok' }>): string => {
  if (outcome.kind !== 'rejected') return `portal.failure.${outcome.kind}`;
  const key = outcome.reason.split('.').at(-1) ?? '';
  return KNOWN.has(key) ? `ui.attendance.refused.${key}` : 'ui.attendance.refused.other';
};

export const askPunchFix = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const attendanceDate = text(form, 'attendanceDate');
  const punchKind = text(form, 'punchKind');
  const time = text(form, 'time');
  const reason = text(form, 'reason').slice(0, 500);

  if (
    !DATE.test(attendanceDate) ||
    !TIME.test(time) ||
    (punchKind !== 'clock_in' && punchKind !== 'clock_out') ||
    reason === ''
  ) {
    back(language, 'failed', 'ui.attendance.refused.incomplete');
  }

  // The time is read in the reader's own attendance zone, as the server reports it.
  const mine = await apiGet<OwnAttendance>('/me/attendance');
  const zone = mine.kind === 'ok' ? mine.value.zone : 'UTC';
  const occurredAt = instantIn(attendanceDate, time, zone);

  if (occurredAt === undefined) back(language, 'failed', 'ui.attendance.refused.incomplete');

  const sent = await apiPost('/me/attendance/corrections', {
    attendanceDate,
    punchKind,
    occurredAt,
    reason,
  });

  if (sent.kind !== 'ok') back(language, 'failed', reasonOf(sent));
  back(language, 'fixSent');
};

export const withdrawPunchFix = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const correctionId = text(form, 'correctionId');
  const expectedVersion = Number(text(form, 'version'));

  if (!UUID.test(correctionId) || !Number.isInteger(expectedVersion)) back(language, 'failed');

  const withdrawn = await apiPost(`/me/attendance/corrections/${correctionId}/withdrawal`, {
    expectedVersion,
  });

  if (withdrawn.kind !== 'ok') back(language, 'failed', reasonOf(withdrawn));
  back(language, 'fixWithdrawn');
};
