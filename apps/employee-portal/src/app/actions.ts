'use server';

import { redirect } from 'next/navigation';

import { apiPost, type ApiOutcome } from '../shell/api';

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

const text = (form: FormData, name: string): string => {
  const value = form.get(name);

  return typeof value === 'string' ? value.trim() : '';
};

/** Typed on the binding, so the compiler knows nothing runs after it. */
const back: (language: string, notice: string, reason?: string) => never = (
  language,
  notice,
  reason,
) =>
  redirect(
    `/?lang=${language === 'ar' ? 'ar' : 'en'}&notice=${notice}${
      reason === undefined ? '' : `&reason=${encodeURIComponent(reason)}`
    }`,
  );

export const askForLeave = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const leaveTypeId = text(form, 'leaveTypeId');
  const fromDate = text(form, 'fromDate');
  const toDate = text(form, 'toDate');
  const note = text(form, 'justification').slice(0, MAX_NOTE);

  if (!UUID.test(leaveTypeId) || !DATE.test(fromDate) || !DATE.test(toDate)) {
    back(language, 'failed', 'leave.rejection.date_malformed');
  }

  const raised = await apiPost<{ readonly leaveRequestId: string }>('/me/leave/requests', {
    leaveTypeId,
    fromDate,
    toDate,
    ...(note === '' ? {} : { justification: note }),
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

/** A refusal's catalogue key, or the kind of failure when there is no business reason. */
const reasonOf = (outcome: Exclude<ApiOutcome<unknown>, { readonly kind: 'ok' }>): string =>
  outcome.kind === 'rejected' ? outcome.reason : `portal.failure.${outcome.kind}`;
