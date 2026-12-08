'use server';

import { redirect } from 'next/navigation';

import { apiPost, type ApiOutcome } from '../shell/api';
import { uploadedAll } from '../shell/uploads';

/**
 * Claiming overtime or a reimbursement, and taking a claim back (ADR-0087). The form names no
 * employee: the API resolves whose claim it is from the session.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const AMOUNT = /^\d{1,9}(\.\d{1,3})?$/;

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
    `/claims?lang=${language === 'ar' ? 'ar' : 'en'}&notice=${notice}${
      reason === undefined ? '' : `&reason=${encodeURIComponent(reason)}`
    }#my-claims`,
  );

const reasonOf = (outcome: Exclude<ApiOutcome<unknown>, { readonly kind: 'ok' }>): string =>
  outcome.kind === 'rejected' ? outcome.reason : `portal.failure.${outcome.kind}`;

/**
 * The fields only one kind of claim has: times for overtime, an amount for an expense, and nothing
 * but the day for work from home (owner, 8 Dec 2026).
 */
const detailsOf = (form: FormData, language: string): Record<string, string> => {
  if (text(form, 'kind') === 'remote_work') return {};
  if (text(form, 'kind') === 'overtime') {
    const startTime = text(form, 'startTime');
    const endTime = text(form, 'endTime');

    if (!TIME.test(startTime) || !TIME.test(endTime)) {
      back(language, 'failed', 'leave.rejection.claim_time_invalid');
    }
    return { startTime, endTime };
  }

  const amount = text(form, 'amount').replace(',', '.');

  if (!AMOUNT.test(amount)) back(language, 'failed', 'leave.rejection.claim_amount_invalid');
  return { amount };
};

export const raiseClaim = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const claimTypeId = text(form, 'claimTypeId');
  const workDate = text(form, 'workDate');

  if (!UUID.test(claimTypeId) || !DATE.test(workDate)) {
    back(language, 'failed', 'leave.rejection.claim_date_invalid');
  }

  const details = detailsOf(form, language);
  const project = text(form, 'project').slice(0, 120);
  const note = text(form, 'note').slice(0, 1024);
  const attachmentIds = await uploadedAll(form, (reason) => back(language, 'failed', reason));
  const raised = await apiPost<{ readonly state: string }>('/me/leave/claims', {
    claimTypeId,
    workDate,
    ...details,
    ...(project === '' ? {} : { project }),
    ...(note === '' ? {} : { note }),
    ...(attachmentIds.length === 0 ? {} : { attachmentIds }),
  });

  if (raised.kind !== 'ok') back(language, 'failed', reasonOf(raised));
  back(language, 'claimSent');
};

export const withdrawClaim = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const claimId = text(form, 'claimId');
  const expectedVersion = Number(text(form, 'version'));

  if (!UUID.test(claimId) || !Number.isInteger(expectedVersion)) back(language, 'failed');

  const withdrawn = await apiPost(`/me/leave/claims/${claimId}/withdrawal`, { expectedVersion });

  if (withdrawn.kind !== 'ok') back(language, 'failed', reasonOf(withdrawn));
  back(language, 'claimWithdrawn');
};
