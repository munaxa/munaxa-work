'use server';

import { redirect } from 'next/navigation';

import { apiPost, type ApiOutcome } from '../shell/api';

/**
 * The manager's one write: deciding a direct report's leave request.
 *
 * A server action, so the session cookie never reaches script and Next's same-origin check applies.
 * Whether the request belongs to somebody in the manager's team is decided by the API from the
 * session; a crafted form naming another request answers 404 and changes nothing.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECISIONS = new Set(['approved', 'rejected']);
const MAX_COMMENT = 1024;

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

const reasonOf = (outcome: Exclude<ApiOutcome<unknown>, { readonly kind: 'ok' }>): string =>
  outcome.kind === 'rejected' ? outcome.reason : `portal.failure.${outcome.kind}`;

export const decideLeave = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const leaveRequestId = text(form, 'leaveRequestId');
  const decision = text(form, 'decision');
  const expectedVersion = Number(text(form, 'version'));
  const comment = text(form, 'comment').slice(0, MAX_COMMENT);

  if (
    !UUID.test(leaveRequestId) ||
    !DECISIONS.has(decision) ||
    !Number.isInteger(expectedVersion)
  ) {
    back(language, 'failed', 'portal.failure.missing');
  }

  const decided = await apiPost(`/my-team/leave/requests/${leaveRequestId}/decision`, {
    decision,
    expectedVersion,
    ...(comment === '' ? {} : { comment }),
  });

  if (decided.kind !== 'ok') back(language, 'failed', reasonOf(decided));
  back(language, decision);
};

/** Deciding a direct report's overtime or expense claim, on the manager's step (ADR-0087). */
export const decideClaim = async (form: FormData): Promise<void> => {
  const language = text(form, 'lang');
  const claimId = text(form, 'claimId');
  const decision = text(form, 'decision');
  const expectedVersion = Number(text(form, 'version'));
  const comment = text(form, 'comment').slice(0, MAX_COMMENT);

  if (!UUID.test(claimId) || !DECISIONS.has(decision) || !Number.isInteger(expectedVersion)) {
    back(language, 'failed', 'portal.failure.missing');
  }

  const decided = await apiPost(`/my-team/leave/claims/${claimId}/decision`, {
    decision,
    expectedVersion,
    ...(comment === '' ? {} : { comment }),
  });

  if (decided.kind !== 'ok') back(language, 'failed', reasonOf(decided));
  back(language, decision);
};
