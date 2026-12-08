'use server';

import { redirect } from 'next/navigation';

import { apiPost, apiUpload, type ApiOutcome } from '../shell/api';

/**
 * The portal's two writes: asking for one's own leave, and taking an undecided request back.
 *
 * Server actions, so the session cookie never reaches script and Next's own same-origin check
 * applies to every post. The form names no employee: the API resolves whose leave it is from the
 * session, and these actions could not name somebody else if they tried.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NOTE = 1024;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_DOCUMENT = 5 * 1024 * 1024;
const DOCUMENT_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

const text = (form: FormData, name: string): string => {
  const value = form.get(name);

  return typeof value === 'string' ? value.trim() : '';
};

/**
 * Back to the reader's requests, saying what happened. Typed on the binding, so the compiler knows
 * nothing runs after it.
 */
const back: (language: string, notice: string, reason?: string) => never = (
  language,
  notice,
  reason,
) =>
  redirect(
    `/requests?lang=${language === 'ar' ? 'ar' : 'en'}&notice=${notice}${
      reason === undefined ? '' : `&reason=${encodeURIComponent(reason)}`
    }`,
  );

/**
 * Hourly leave: a from and to time on the date makes it an `hours` portion (a type counted in
 * hours, ADR-0086). Only the hours form sends times: leave in days is date to date, with no hours
 * (owner ask 7 Dec 2026), whatever else a crafted post carries.
 */
const hoursOf = (form: FormData, onDate: string): Record<string, unknown> => {
  const startLocal = text(form, 'startTime');
  const endLocal = text(form, 'endTime');

  return text(form, 'kind') === 'hours' && TIME.test(startLocal) && TIME.test(endLocal)
    ? { portions: [{ onDate, portion: 'hours', startLocal, endLocal }] }
    : {};
};

/** The document chosen on the form, uploaded first; its id is what the request claims. */
const uploaded = async (form: FormData, language: string): Promise<string | undefined> => {
  const file = form.get('document');

  if (!(file instanceof File) || file.size === 0) return undefined;
  if (file.size > MAX_DOCUMENT) back(language, 'failed', 'leave.rejection.attachment_too_large');
  if (!DOCUMENT_TYPES.has(file.type)) {
    back(language, 'failed', 'leave.rejection.attachment_type_not_allowed');
  }

  const stored = await apiUpload<{ readonly attachmentId: string }>('/me/leave/documents', file);

  if (stored.kind !== 'ok') back(language, 'failed', reasonOf(stored));
  return stored.value.attachmentId;
};

export const askForLeave = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const leaveTypeId = text(form, 'leaveTypeId');
  const fromDate = text(form, 'fromDate');
  // Hours are asked for on one day: the hours form sends no last date.
  const toDate = text(form, 'kind') === 'hours' ? fromDate : text(form, 'toDate');
  const note = text(form, 'justification').slice(0, MAX_NOTE);

  if (!UUID.test(leaveTypeId) || !DATE.test(fromDate) || !DATE.test(toDate)) {
    back(language, 'failed', 'leave.rejection.date_malformed');
  }

  const attachmentId = await uploaded(form, language);
  const raised = await apiPost<{ readonly leaveRequestId: string }>('/me/leave/requests', {
    leaveTypeId,
    fromDate,
    toDate,
    ...hoursOf(form, fromDate),
    ...(note === '' ? {} : { justification: note }),
    ...(attachmentId === undefined ? {} : { attachmentId }),
  });

  if (raised.kind !== 'ok') back(language, 'failed', reasonOf(raised));

  const submitted = await apiPost<{ readonly state: string }>(
    `/me/leave/requests/${raised.value.leaveRequestId}/submission`,
    { expectedVersion: 1 },
  );

  if (submitted.kind !== 'ok') back(language, 'failed', reasonOf(submitted));
  back(language, submitted.value.state === 'approved' ? 'approved' : 'sent');
};

export const withdrawLeave = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const leaveRequestId = text(form, 'leaveRequestId');
  const expectedVersion = Number(text(form, 'version'));

  if (!UUID.test(leaveRequestId) || !Number.isInteger(expectedVersion)) back(language, 'failed');

  const withdrawn = await apiPost(`/me/leave/requests/${leaveRequestId}/withdrawal`, {
    expectedVersion,
  });

  if (withdrawn.kind !== 'ok') back(language, 'failed', reasonOf(withdrawn));
  back(language, 'withdrawn');
};

/** Approved leave the reader cancels because they came to work; the days return (owner, 8 Dec). */
export const cancelApprovedLeave = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const leaveRequestId = text(form, 'leaveRequestId');
  const expectedVersion = Number(text(form, 'version'));

  if (!UUID.test(leaveRequestId) || !Number.isInteger(expectedVersion)) back(language, 'failed');

  const cancelled = await apiPost(`/me/leave/requests/${leaveRequestId}/cancellation`, {
    expectedVersion,
  });

  if (cancelled.kind !== 'ok') back(language, 'failed', reasonOf(cancelled));
  back(language, 'cancelled');
};

/** A refusal's catalogue key, or the kind of failure when there is no business reason. */
const reasonOf = (outcome: Exclude<ApiOutcome<unknown>, { readonly kind: 'ok' }>): string =>
  outcome.kind === 'rejected' ? outcome.reason : `portal.failure.${outcome.kind}`;
