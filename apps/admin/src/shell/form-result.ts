import { randomUUID } from 'node:crypto';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import type { WriteOutcome } from './api-write';
import { MFA_REQUIRED } from './api-request';
import { problemText } from './problem-text';
import { PORTAL_COOKIE, safeReturnTo } from './session-continuity';

/**
 * What a form tells the person after it was sent, and how that message survives the redirect.
 *
 * Every form here posts to a server action, which writes through the API and then redirects back to
 * the page it came from (post, redirect, get: a reload never sends the form twice). The message has
 * to cross that redirect. It travels in a short-lived, `httpOnly` cookie rather than in the address:
 * the API's own explanation of a refusal is meant for the person who caused it, and an address is
 * something people copy, share and have logged. A one-time identifier in the address ties the
 * message to the page it was meant for, so a stale message never reappears on another page.
 */

export { FLASH_COOKIE, FLASH_PARAMETER } from './form-result-names';
import { FLASH_COOKIE, FLASH_PARAMETER } from './form-result-names';
const FLASH_SECONDS = 60;

export interface Flash {
  readonly id: string;
  readonly tone: 'success' | 'danger';
  /** A catalogue key under `admin.result` or `admin.problem`. */
  readonly message: string;
  readonly status?: number;
  /** The API's own explanation of a refusal. Never shown for a success. */
  readonly detail?: string;
  /** Numbers the message names (`{done}`, `{failed}`): counts only, never free text. */
  readonly counts?: Readonly<Record<string, number>>;
  /**
   * A setup code to hand to an employee with no email (ADR-0083): shown once, on the page the
   * administrator returns to, from this short-lived `httpOnly` cookie and nowhere else.
   */
  readonly handover?: SetupCodeHandover;
  /**
   * A fingerprint connector's connection key (15 Dec 2026): shown once, like a setup code, from
   * this short-lived `httpOnly` cookie and nowhere else. Work keeps only its digest.
   */
  readonly connectionKey?: string;
}

const CONNECTION_KEY = /^mxk_[A-Za-z0-9_-]{43}_[A-Za-z0-9_-]{43}$/;

const connectionKeyOf = (value: unknown): { readonly connectionKey?: string } =>
  typeof value === 'string' && CONNECTION_KEY.test(value) ? { connectionKey: value } : {};

/** What an employee with no email types to choose their password. */
export interface SetupCodeHandover {
  readonly code: string;
  readonly expiresAt: string;
  readonly organisation: string;
  readonly employeeNumber: string;
}

const handoverOf = (value: unknown): SetupCodeHandover | undefined => {
  if (typeof value !== 'object' || value === null) return undefined;
  const { code, expiresAt, organisation, employeeNumber } = value as Record<string, unknown>;
  return typeof code === 'string' &&
    /^\d{8}$/.test(code) &&
    typeof expiresAt === 'string' &&
    typeof organisation === 'string' &&
    typeof employeeNumber === 'string'
    ? { code, expiresAt, organisation, employeeNumber }
    : undefined;
};

const encode = (flash: Flash): string => Buffer.from(JSON.stringify(flash)).toString('base64url');

const countsOf = (value: unknown): Readonly<Record<string, number>> | undefined => {
  if (typeof value !== 'object' || value === null) return undefined;
  const entries = Object.entries(value as Record<string, unknown>).filter(
    (entry): entry is [string, number] =>
      /^[a-z]{1,16}$/i.test(entry[0]) && Number.isSafeInteger(entry[1]),
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries.slice(0, 8));
};

const countsField = (value: unknown): { readonly counts?: Readonly<Record<string, number>> } => {
  const counts = countsOf(value);
  return counts === undefined ? {} : { counts };
};

const decode = (value: string | undefined): Flash | undefined => {
  if (value === undefined) return undefined;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<Flash>;
    if (typeof parsed.id !== 'string' || typeof parsed.message !== 'string') return undefined;
    return {
      id: parsed.id,
      tone: parsed.tone === 'success' ? 'success' : 'danger',
      message: parsed.message,
      ...(typeof parsed.status === 'number' ? { status: parsed.status } : {}),
      ...(typeof parsed.detail === 'string' ? { detail: parsed.detail } : {}),
      ...countsField(parsed.counts),
      ...connectionKeyOf(parsed.connectionKey),
      ...(handoverOf(parsed.handover) === undefined
        ? {}
        : { handover: handoverOf(parsed.handover) as SetupCodeHandover }),
    };
  } catch {
    return undefined;
  }
};

/** The address to return to, with the one-time message identifier added. Always this portal's. */
export const withFlash = (back: string, id: string): string => {
  const safe = safeReturnTo(back);
  const url = new URL(safe, 'http://portal.invalid');
  url.searchParams.set(FLASH_PARAMETER, id);
  return `${url.pathname}${url.search}`;
};

/** The catalogue key for a refusal, chosen by what the status means to the person. */
export const problemKey = (status: number): string => {
  if (status === 401) return 'admin.problem.signedOut';
  if (status === 402) return 'admin.problem.notLicensed';
  if (status === 403) return 'admin.problem.forbidden';
  if (status === 404) return 'admin.problem.notFound';
  if (status === 409) return 'admin.problem.conflict';
  if (status === 400 || status === 422) return 'admin.problem.invalid';
  if (status === 429) return 'admin.problem.tooMany';
  return 'admin.problem.unavailable';
};

/**
 * Refusals whose code says more than their status. Each names what the person can do about it;
 * a 409 "conflict" for "they would both prepare and approve payroll" would leave them guessing.
 */
const CODE_KEYS: Readonly<Record<string, string>> = {
  [MFA_REQUIRED]: 'admin.problem.mfaRequired',
  'work.reauthentication_required': 'admin.problem.reauthenticate',
  'work.self_assignment_refused': 'admin.problem.selfAssignment',
  'work.segregation_of_duties': 'admin.problem.segregation',
  'work.last_administrator': 'admin.problem.lastAdministrator',
  'work.member_not_active': 'admin.problem.memberNotActive',
  // Removing an outside person from the company (16 Dec 2026).
  'work.remove_administrator': 'admin.problem.removeAdministrator',
  'work.remove_has_job': 'admin.problem.removeHasJob',
  'work.remove_self': 'admin.problem.removeSelf',
  'work.remove_protected': 'admin.problem.removeProtected',
  'work.member_account_disabled': 'admin.problem.accountDisabled',
  'work.role_assignment_too_large': 'admin.problem.tooManyRoles',
  'work.role_administration_unavailable': 'admin.problem.rolesUnavailable',
  'work.role_administration_forbidden': 'admin.problem.rolesForbidden',
  // Adding an employee's login (munaxa-work#73).
  'work.invalid_email': 'admin.problem.invalidEmail',
  'work.employment_not_found': 'admin.problem.employmentNotFound',
  'work.employment_has_login': 'admin.problem.employmentHasLogin',
  'work.login_unavailable': 'admin.problem.loginUnavailable',
  'work.login_email_not_on_record': 'admin.problem.loginEmailNotOnRecord',
  'work.login_in_use': 'admin.problem.loginInUse',
  'work.login_in_use_elsewhere': 'admin.problem.loginInUseElsewhere',
  'work.login_daily_limit': 'admin.problem.loginDailyLimit',
  'work.member_conflict': 'admin.problem.memberConflict',
  'work.platform_account_unknown': 'admin.problem.accountUnknown',
  'work.invited_recently': 'admin.problem.invitedRecently',
  'work.invitation_not_sent': 'admin.problem.invitationNotSent',
  'work.identity_unavailable': 'admin.problem.identityUnavailable',
  // Resetting a member's two-step sign-in.
  'work.two_step_reset_reauthenticate': 'admin.problem.reauthenticateReset',
  'work.two_step_not_enrolled': 'admin.problem.twoStepNotEnrolled',
  'work.two_step_self_reset': 'admin.problem.twoStepSelfReset',
  'work.two_step_reset_elsewhere': 'admin.problem.twoStepElsewhere',
  'work.two_step_reset_limit': 'admin.problem.twoStepLimit',
  'work.two_step_reset_unavailable': 'admin.problem.twoStepUnavailable',
  'work.two_step_reset_second_admin': 'admin.problem.twoStepSecondAdmin',
  // Employee numbers and setup codes (ADR-0083).
  'work.invalid_employee_number': 'admin.problem.invalidEmployeeNumber',
  'work.employee_number_taken': 'admin.problem.employeeNumberTaken',
  'work.employee_number_required': 'admin.problem.employeeNumberRequired',
  'work.employment_has_no_login': 'admin.problem.employmentHasNoLogin',
  'work.rehire_not_possible': 'admin.problem.rehireNotPossible',
  'work.setup_code_reauthenticate': 'admin.problem.setupCodeReauthenticate',
  'work.setup_code_has_email': 'admin.problem.setupCodeHasEmail',
  'work.setup_code_privileged': 'admin.problem.setupCodePrivileged',
  'work.setup_code_limit': 'admin.problem.setupCodeLimit',
  'work.setup_code_unavailable': 'admin.problem.setupCodeUnavailable',
  // The sign-in rule (Identity ADR-0018).
  'work.sign_in_rule_reauthenticate': 'admin.problem.signInRuleReauthenticate',
};

/**
 * The catalogue key for a refusal: its code's when it has one, else its status's.
 *
 * A 409 is not always a stale write. When its detail is a business rule the module words (a
 * manager loop, a placement changed before one exists), "someone changed this" sent HR looking for
 * a colleague who did not exist (walkthrough 2 Dec); the title then says the change was refused and
 * the detail says why.
 */
export const refusalKey = (status: number, code: string | undefined, detail?: string): string => {
  const byCode = code === undefined ? undefined : CODE_KEYS[code];
  if (byCode !== undefined) return byCode;
  if (status === 409 && detail !== undefined && problemText(detail, 'en') !== detail) {
    return 'admin.problem.refused';
  }
  return problemKey(status);
};

/**
 * Records what happened and sends the person back.
 *
 * `redirect` throws by design (it is how Next.js leaves a server action), so this is always the
 * last statement of an action and never sits inside a `try`.
 */
export const finish = async (
  outcome: WriteOutcome,
  back: string,
  successKey: string,
  next?: string,
  handover?: SetupCodeHandover,
): Promise<never> => {
  const id = randomUUID();
  const flash: Flash =
    outcome.kind === 'ok'
      ? {
          id,
          tone: 'success',
          message: successKey,
          ...(handover === undefined ? {} : { handover }),
        }
      : {
          id,
          tone: 'danger',
          message: refusalKey(outcome.status, outcome.code, outcome.detail),
          status: outcome.status,
          ...(outcome.detail === undefined ? {} : { detail: outcome.detail }),
        };

  (await cookies()).set(FLASH_COOKIE, encode(flash), { ...PORTAL_COOKIE, maxAge: FLASH_SECONDS });
  redirect(withFlash(outcome.kind === 'ok' && next !== undefined ? next : back, id));
};

/** A new connection key, shown once on the page the administrator returns to (15 Dec 2026). */
export const finishWithConnectionKey = async (
  outcome: WriteOutcome<{ readonly key?: unknown }>,
  back: string,
): Promise<never> => {
  const key = outcome.kind === 'ok' ? connectionKeyOf(outcome.value?.key) : {};
  if (outcome.kind !== 'ok' || key.connectionKey === undefined) {
    return finish(outcome.kind === 'ok' ? { kind: 'failed', status: 0 } : outcome, back, '');
  }
  const id = randomUUID();
  const flash: Flash = { id, tone: 'success', message: 'admin.result.connectionKeyMade', ...key };
  (await cookies()).set(FLASH_COOKIE, encode(flash), { ...PORTAL_COOKIE, maxAge: FLASH_SECONDS });
  redirect(withFlash(back, id));
};

/** Says what happened with numbers in it ("12 days recalculated, 3 could not be"). */
export const report = async (
  back: string,
  tone: Flash['tone'],
  message: string,
  counts: Readonly<Record<string, number>>,
): Promise<never> => {
  const id = randomUUID();
  (await cookies()).set(FLASH_COOKIE, encode({ id, tone, message, counts }), {
    ...PORTAL_COOKIE,
    maxAge: FLASH_SECONDS,
  });
  redirect(withFlash(back, id));
};

/** Refuses a form before it reaches the API, with the same kind of message the API would give. */
export const refuse = async (back: string, message: string): Promise<never> => {
  const id = randomUUID();
  (await cookies()).set(FLASH_COOKIE, encode({ id, tone: 'danger', message }), {
    ...PORTAL_COOKIE,
    maxAge: FLASH_SECONDS,
  });
  redirect(withFlash(back, id));
};

/** The message meant for this page, if there is one. */
export const readFlash = async (id: string | undefined): Promise<Flash | undefined> => {
  if (id === undefined) return undefined;
  const flash = decode((await cookies()).get(FLASH_COOKIE)?.value);
  return flash?.id === id ? flash : undefined;
};
