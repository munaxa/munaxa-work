import { HttpException, HttpStatus } from '@nestjs/common';

import {
  IdentityWorkRolesClient,
  isRecord,
  isString,
  type WorkRoleCall,
} from './work-roles.client.js';

/**
 * Identity's organisation account routes, as Work's API calls them for a company administrator
 * ("Add employee login", walkthrough C-1; contract in Identity's
 * `docs/runbooks/organisation-roles.md`, "Accounts").
 *
 * The same caller as the role routes: the administrator's own bearer token and Work's product
 * credential, so Identity decides as that person, in their own organisation, and audits it. Work
 * never chooses a password and never sees one: Identity makes the account unusable until the
 * person follows the emailed link, which also marks their address checked.
 *
 * Every answer is read strictly; anything Identity does not document is
 * `503 work.identity_unavailable`, never a guess.
 */

export type LoginResult =
  | 'invited'
  | 'reinvited'
  | 'already-invited'
  | 'exists'
  | 'company-sign-in'
  /** A login with no email address: the person signs in with the organisation and number. */
  | 'without-email';

export interface AddedLogin {
  readonly accountId: string;
  readonly result: LoginResult;
  readonly emailVerified: boolean;
  readonly created: boolean;
  /** Whether this call gave the role (false: the account held it already). */
  readonly roleChanged?: boolean;
  /** The number the person signs in with, with the organisation (ADR-0083). */
  readonly employeeNumber?: string;
}

export interface LoginDirectoryEntry {
  readonly accountId: string;
  /** Null for a login with no email address (ADR-0083). */
  readonly email: string | null;
  /** The number the person signs in with, with the organisation; null when none. */
  readonly employeeNumber: string | null;
  readonly displayName: string | null;
  readonly status: string;
  readonly emailVerified: boolean;
  readonly invitationPending: boolean;
}

export interface NewLogin {
  /** Undefined: a login with no email address (ADR-0083). */
  readonly email?: string;
  /** The employment's number: with the organisation, the person signs in with it. */
  readonly employeeNumber?: string;
  readonly displayName?: string;
  readonly locale?: 'en' | 'ar';
  readonly role: string;
  /**
   * The job it is for, as the administrators' notice names it (Identity ADR-0016): the employment
   * number. Only shown in the email Identity sends when an HR officer gives the login.
   */
  readonly job?: string;
}

const RESULTS: ReadonlySet<string> = new Set([
  'invited',
  'reinvited',
  'already-invited',
  'exists',
  'company-sign-in',
  'without-email',
]);

const addedFrom = (body: unknown): AddedLogin | undefined =>
  isRecord(body) &&
  isString(body.accountId) &&
  isString(body.result) &&
  RESULTS.has(body.result) &&
  typeof body.emailVerified === 'boolean' &&
  typeof body.created === 'boolean'
    ? {
        accountId: body.accountId,
        result: body.result as LoginResult,
        emailVerified: body.emailVerified,
        created: body.created,
        ...(isString(body.employeeNumber) ? { employeeNumber: body.employeeNumber } : {}),
        ...(isRecord(body.role) && typeof body.role.changed === 'boolean'
          ? { roleChanged: body.role.changed }
          : {}),
      }
    : undefined;

const nullableString = (value: unknown): value is string | null =>
  value === null || isString(value);

const entryFrom = (entry: unknown): LoginDirectoryEntry | undefined => {
  if (!isRecord(entry)) return undefined;
  const { accountId, email, displayName, status, emailVerified, invitationPending } = entry;
  // Absent from an Identity older than employee numbers: none.
  const employeeNumber = entry.employeeNumber ?? null;
  const texts =
    isString(accountId) &&
    isString(status) &&
    nullableString(email) &&
    nullableString(employeeNumber) &&
    nullableString(displayName);
  const flags = typeof emailVerified === 'boolean' && typeof invitationPending === 'boolean';
  if (!texts || !flags) return undefined;
  return {
    accountId,
    email,
    employeeNumber,
    displayName,
    status,
    emailVerified,
    invitationPending,
  };
};

const directoryFrom = (body: unknown): readonly LoginDirectoryEntry[] | undefined => {
  if (!isRecord(body) || !Array.isArray(body.accounts)) return undefined;
  const entries: LoginDirectoryEntry[] = [];
  for (const raw of body.accounts as unknown[]) {
    const entry = entryFrom(raw);
    if (entry === undefined) return undefined;
    entries.push(entry);
  }
  return entries;
};

const resentFrom = (body: unknown): { readonly accountId: string } | undefined =>
  isRecord(body) && isString(body.accountId) && body.result === 'reinvited'
    ? { accountId: body.accountId }
    : undefined;

const withdrawnFrom = (
  body: unknown,
): { readonly accountId: string; readonly rolesRemoved: readonly string[] } | undefined =>
  isRecord(body) &&
  isString(body.accountId) &&
  body.revoked === true &&
  Array.isArray(body.rolesRemoved) &&
  (body.rolesRemoved as unknown[]).every(isString)
    ? { accountId: body.accountId, rolesRemoved: body.rolesRemoved as string[] }
    : undefined;

/** What Identity did when asked to reset a member's two-step sign-in. */
export type TwoStepReset =
  | {
      readonly accountId: string;
      readonly result: 'reset';
      /** Whether the email telling the person left Identity. */
      readonly notified: boolean;
    }
  | {
      readonly accountId: string;
      readonly result: 'approval-needed';
      /** Until when a second administrator can make the same request. */
      readonly expiresAt: string;
    };

const twoStepResetFrom = (body: unknown): TwoStepReset | undefined => {
  if (!isRecord(body) || !isString(body.accountId)) return undefined;
  if (body.result === 'reset' && typeof body.notified === 'boolean') {
    return { accountId: body.accountId, result: 'reset', notified: body.notified };
  }
  if (body.result === 'approval-needed' && isString(body.expiresAt)) {
    return { accountId: body.accountId, result: 'approval-needed', expiresAt: body.expiresAt };
  }
  return undefined;
};

export class IdentityAccountsClient extends IdentityWorkRolesClient {
  /** Add (invite or link) a sign-in in the administrator's organisation, with a Work role. */
  public async addLogin(call: WorkRoleCall, login: NewLogin): Promise<AddedLogin> {
    return this.call('POST', 'accounts', call, addedFrom, {
      ...(login.email === undefined ? {} : { email: login.email }),
      ...(login.employeeNumber === undefined ? {} : { employeeNumber: login.employeeNumber }),
      role: login.role,
      ...(login.displayName === undefined ? {} : { displayName: login.displayName }),
      ...(login.locale === undefined ? {} : { locale: login.locale }),
      ...(login.job === undefined ? {} : { job: login.job }),
    });
  }

  /** Who these accounts are; unknown ids, and other organisations' ids, are left out. */
  public async directory(
    call: WorkRoleCall,
    accountIds: readonly string[],
  ): Promise<readonly LoginDirectoryEntry[]> {
    if (accountIds.length === 0) return [];
    const ids = accountIds.map((id) => encodeURIComponent(id)).join(',');
    return this.call('GET', `accounts?ids=${ids}`, call, directoryFrom);
  }

  public async resendInvitation(call: WorkRoleCall, accountId: string): Promise<void> {
    await this.call(
      'POST',
      `accounts/${encodeURIComponent(accountId)}/invitation`,
      call,
      resentFrom,
    );
  }

  /**
   * Reset a member's two-step sign-in (lost phone and codes). Identity decides everything: a fresh
   * confirmation, own organisation, never themselves, a second administrator for an administrator.
   * Its "confirm it is you" refusal gets this action's own code, so the screen says why.
   */
  public async resetTwoStep(call: WorkRoleCall, accountId: string): Promise<TwoStepReset> {
    try {
      return await this.call(
        'POST',
        `accounts/${encodeURIComponent(accountId)}/two-step-reset`,
        call,
        twoStepResetFrom,
      );
    } catch (error: unknown) {
      if (error instanceof HttpException && codeOf(error) === 'work.reauthentication_required') {
        throw new HttpException(
          {
            message:
              'Resetting two-step sign-in needs you to confirm it is you. Sign in again, then retry within five minutes.',
            code: 'work.two_step_reset_reauthenticate',
          },
          HttpStatus.FORBIDDEN,
        );
      }
      throw error;
    }
  }

  /**
   * A setup code for a member with no email address (ADR-0083): eight digits, 72 hours, once. The
   * administrator hands it over; the person types it with the organisation and their number to
   * choose their own password. Identity decides who may: a fresh confirmation, own organisation,
   * never themselves, never an administrator or privileged role, never a login with an address.
   */
  public async setupCode(call: WorkRoleCall, accountId: string): Promise<SetupCode> {
    try {
      return await this.call(
        'POST',
        `accounts/${encodeURIComponent(accountId)}/setup-code`,
        call,
        setupCodeFrom,
      );
    } catch (error: unknown) {
      if (error instanceof HttpException && codeOf(error) === 'work.reauthentication_required') {
        throw new HttpException(
          {
            message:
              'Giving a setup code needs you to confirm it is you. Sign in again, then retry within five minutes.',
            code: 'work.setup_code_reauthenticate',
          },
          HttpStatus.FORBIDDEN,
        );
      }
      throw error;
    }
  }

  /** Give a login its employee number, change it, or (`null`) take it away (ADR-0083). */
  public async setEmployeeNumber(
    call: WorkRoleCall,
    accountId: string,
    employeeNumber: string | null,
  ): Promise<{ readonly employeeNumber: string | null; readonly changed: boolean }> {
    return this.call(
      'PUT',
      `accounts/${encodeURIComponent(accountId)}/employee-number`,
      call,
      employeeNumberFrom,
      { employeeNumber },
    );
  }

  /**
   * End a person's sign-in to this organisation everywhere, or (`false`) let them in again (owner
   * decision, 13 Dec 2026). Identity decides who may: an administrator, or HR for an employee-only
   * login; never oneself, an administrator or a privileged role; a confirmed session.
   */
  public async blockSignIn(
    call: WorkRoleCall,
    accountId: string,
    blocked: boolean,
  ): Promise<{ readonly blocked: boolean; readonly sessionsEnded: number }> {
    return this.call(
      blocked ? 'POST' : 'DELETE',
      `accounts/${encodeURIComponent(accountId)}/sign-in-block`,
      call,
      blockedFrom,
    );
  }

  /**
   * The organisation's rule for passwords once people have a passkey (Identity ADR-0018, owner
   * 14 Dec 2026), and how many people have one. Identity decides who may: the administrator.
   */
  public async signInRule(call: WorkRoleCall): Promise<SignInRule> {
    return this.call('GET', 'sign-in', call, signInRuleFrom);
  }

  public async setSignInRule(call: WorkRoleCall, passwordRule: PasswordRule): Promise<SignInRule> {
    try {
      return await this.call('PUT', 'sign-in', call, signInRuleFrom, { passwordRule });
    } catch (error: unknown) {
      if (error instanceof HttpException && codeOf(error) === 'work.reauthentication_required') {
        throw new HttpException(
          {
            message:
              'Changing how people sign in needs you to confirm it is you. Sign in again, then retry within five minutes.',
            code: 'work.sign_in_rule_reauthenticate',
          },
          HttpStatus.FORBIDDEN,
        );
      }
      throw error;
    }
  }

  public async withdrawInvitation(
    call: WorkRoleCall,
    accountId: string,
  ): Promise<{ readonly rolesRemoved: readonly string[] }> {
    return this.call(
      'DELETE',
      `accounts/${encodeURIComponent(accountId)}/invitation`,
      call,
      withdrawnFrom,
    );
  }
}

export const PASSWORD_RULES = ['everyone', 'admins-and-hr', 'passkey-holders'] as const;
export type PasswordRule = (typeof PASSWORD_RULES)[number];

export interface SignInRule {
  readonly passkeysAvailable: boolean;
  readonly passwordRule: PasswordRule;
  readonly stats: {
    readonly people: number;
    readonly peopleWithPasskey: number;
    readonly adminsAndHr: number;
    readonly adminsAndHrWithPasskey: number;
  };
}

const count = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;

const signInRuleFrom = (body: unknown): SignInRule | undefined => {
  if (!isRecord(body) || typeof body.passkeysAvailable !== 'boolean') return undefined;
  const rule = body.passwordRule;
  if (!PASSWORD_RULES.includes(rule as PasswordRule) || !isRecord(body.stats)) return undefined;
  const people = count(body.stats.people);
  const peopleWithPasskey = count(body.stats.peopleWithPasskey);
  const adminsAndHr = count(body.stats.adminsAndHr);
  const adminsAndHrWithPasskey = count(body.stats.adminsAndHrWithPasskey);
  if (
    people === undefined ||
    peopleWithPasskey === undefined ||
    adminsAndHr === undefined ||
    adminsAndHrWithPasskey === undefined
  ) {
    return undefined;
  }
  return {
    passkeysAvailable: body.passkeysAvailable,
    passwordRule: rule as PasswordRule,
    stats: { people, peopleWithPasskey, adminsAndHr, adminsAndHrWithPasskey },
  };
};

/** A setup code, as Identity issued it: shown once to the administrator, never stored by Work. */
export interface SetupCode {
  readonly accountId: string;
  readonly code: string;
  readonly expiresAt: string;
  readonly organisation: string;
  readonly employeeNumber: string;
}

const setupCodeFrom = (body: unknown): SetupCode | undefined =>
  isRecord(body) &&
  isString(body.accountId) &&
  isString(body.code) &&
  /^\d{8}$/.test(body.code) &&
  isString(body.expiresAt) &&
  isString(body.organisation) &&
  isString(body.employeeNumber)
    ? {
        accountId: body.accountId,
        code: body.code,
        expiresAt: body.expiresAt,
        organisation: body.organisation,
        employeeNumber: body.employeeNumber,
      }
    : undefined;

const employeeNumberFrom = (
  body: unknown,
): { readonly employeeNumber: string | null; readonly changed: boolean } | undefined =>
  isRecord(body) &&
  (body.employeeNumber === null || isString(body.employeeNumber)) &&
  typeof body.changed === 'boolean'
    ? { employeeNumber: body.employeeNumber, changed: body.changed }
    : undefined;

const blockedFrom = (
  body: unknown,
): { readonly blocked: boolean; readonly sessionsEnded: number } | undefined =>
  isRecord(body) && typeof body.blocked === 'boolean'
    ? {
        blocked: body.blocked,
        sessionsEnded: typeof body.sessionsEnded === 'number' ? body.sessionsEnded : 0,
      }
    : undefined;

const codeOf = (error: HttpException): string | undefined => {
  const answer = error.getResponse();
  return isRecord(answer) && isString(answer.code) ? answer.code : undefined;
};
