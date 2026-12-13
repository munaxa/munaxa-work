'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalText, segment, text } from '../shell/form-data';
import { finish, refuse, type SetupCodeHandover } from '../shell/form-result';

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
  // No email (ADR-0083): only when the administrator said so, never because the box was empty.
  const noEmail = text(form, 'noEmail') === 'on';
  const email = optionalText(form, 'email');
  if (!noEmail && email === undefined) return refuse(backOf(form), 'admin.problem.emailOrNoEmail');
  const outcome = await apiSend<LoginAdded>('POST', '/identity/employee-logins', {
    employmentId: text(form, 'employmentId'),
    ...(noEmail ? {} : { email }),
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

/**
 * A setup code for an employee with no email (ADR-0083, owner decision 2 Dec 2026). Shown once on
 * the page the administrator comes back to; Work keeps no copy.
 */
export const giveSetupCode = async (form: FormData): Promise<void> => {
  const outcome = await apiSend<SetupCodeHandover>(
    'POST',
    `/identity/members/${segment(form, 'membershipId')}/setup-code`,
  );
  const handover = outcome.kind === 'ok' ? outcome.value : undefined;
  return finish(outcome, backOf(form), 'admin.result.setupCode', undefined, handover);
};

/** Let the job's login sign in with the job's employment number too (ADR-0083). */
export const useEmploymentNumber = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/identity/employments/${segment(form, 'employmentId')}/login/employee-number`,
    ),
    backOf(form),
    'admin.result.employeeNumber',
  );

/**
 * Undo (owner pick 10 Dec 2026): the job's login stops signing in with the employment number and
 * keeps its email. Identity refuses it for a login with no email, whose number is its only name.
 */
export const stopEmploymentNumber = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'DELETE',
      `/identity/employments/${segment(form, 'employmentId')}/login/employee-number`,
    ),
    backOf(form),
    'admin.result.employeeNumberRemoved',
  );

/**
 * Rehire (owner pick 10 Dec 2026): the login of the person's old, ended job moves to their new one.
 * The API checks both jobs are theirs and the old one ended; Identity moves it in one step.
 */
export const moveLoginToJob = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/identity/employments/${segment(form, 'employmentId')}/login/move-from/${segment(form, 'fromEmploymentId')}`,
    ),
    backOf(form),
    'admin.result.loginMoved',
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

const blockPath = (form: FormData): string =>
  `/identity/members/${segment(form, 'membershipId')}/sign-in-block`;

/** End a leaver's sign-in everywhere (owner decision, 13 Dec 2026). */
export const endSignIn = async (form: FormData): Promise<void> =>
  finish(await apiSend('POST', blockPath(form)), backOf(form), 'admin.result.signInBlocked');

/** Let them sign in again, with the password they had. */
export const allowSignIn = async (form: FormData): Promise<void> =>
  finish(await apiSend('DELETE', blockPath(form)), backOf(form), 'admin.result.signInAllowed');
