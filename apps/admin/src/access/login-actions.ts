'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalText, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

import { loginResultKey } from './sign-ins';

/**
 * "Add employee login" and the two things an unused invitation allows (munaxa-work#73).
 *
 * Identity sends the invitation; nobody here sets or sees a password. Adding is idempotent at the
 * API (the same address for the same job answers what the first request made), so a second click
 * after a slow answer is harmless. On success the person lands on that member's sign-in and roles,
 * where anything more than the employee portal is given.
 */

interface LoginAdded {
  readonly membershipId?: string;
  readonly login?: string;
}

const languageOf = (form: FormData): 'en' | 'ar' => (text(form, 'locale') === 'ar' ? 'ar' : 'en');

export const addLogin = async (form: FormData): Promise<void> => {
  const locale = languageOf(form);
  const displayName = optionalText(form, 'displayName');
  const outcome = await apiSend<LoginAdded>('POST', '/identity/employee-logins', {
    employmentId: text(form, 'employmentId'),
    email: text(form, 'email'),
    locale,
    ...(displayName === undefined ? {} : { displayName }),
  });
  const added = outcome.kind === 'ok' ? outcome.value : undefined;
  const next =
    added?.membershipId === undefined
      ? undefined
      : `/access/${encodeURIComponent(added.membershipId)}?lang=${text(form, 'lang') === 'ar' ? 'ar' : 'en'}`;
  return finish(outcome, backOf(form), loginResultKey(added?.login), next);
};

const invitationPath = (form: FormData): string =>
  `/identity/members/${segment(form, 'membershipId')}/login-invitation`;

export const resendInvitation = async (form: FormData): Promise<void> =>
  finish(await apiSend('POST', invitationPath(form)), backOf(form), 'admin.result.invitationSent');

export const withdrawInvitation = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('DELETE', invitationPath(form)),
    backOf(form),
    'admin.result.invitationWithdrawn',
  );

interface TwoStepReset {
  readonly twoStep?: 'reset' | 'approval-needed';
}

/**
 * Reset a member's lost two-step sign-in (owner request, 1 Dec 2026). Identity decides whether this
 * administrator may, and for another administrator waits for a second one; the message says which
 * happened.
 */
export const resetTwoStep = async (form: FormData): Promise<void> => {
  const outcome = await apiSend<TwoStepReset>(
    'POST',
    `/identity/members/${segment(form, 'membershipId')}/two-step-reset`,
  );
  const pending = outcome.kind === 'ok' && outcome.value?.twoStep === 'approval-needed';
  return finish(
    outcome,
    backOf(form),
    pending ? 'admin.result.twoStepResetPending' : 'admin.result.twoStepReset',
  );
};
