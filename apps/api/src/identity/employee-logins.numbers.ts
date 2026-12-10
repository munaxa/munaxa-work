import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import {
  IdentityDispatcher,
  unwrapOrThrow,
  type EmploymentLogin,
  type EmploymentLoginEntry,
  type MemberPlatformAccountEntry,
} from '@work/identity';
import type { Request } from 'express';

import { accountsOf, recordLogin } from './employee-logins.accounts.js';
import { forbidden, type AddLoginInput } from './employee-logins.refusals.js';
import { IdentityAccountsClient, type LoginDirectoryEntry } from './identity-accounts.client.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import {
  EMPLOYEE_LOGIN,
  MANAGE,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  roleCallFor,
  type WorkRolesLimiter,
} from './work-role-calls.js';

/**
 * Employment numbers as sign-in numbers, and setup codes (ADR-0083, Identity ADR-0015, owner
 * request and decision of 2 Dec 2026). The caller's permission is checked by
 * `EmployeeNumberLoginsService` before any of these runs; Identity decides again and audits.
 */

export interface NumberCalls {
  readonly dispatcher: IdentityDispatcher;
  readonly identity: IdentityAccountsClient;
  readonly call: ReturnType<typeof roleCallFor>;
  readonly record: (action: string, subject: string, outcome: string) => void;
}

const notFound = (): NotFoundException =>
  new NotFoundException({ message: 'No such employment.', code: 'work.employment_not_found' });

/** The job's employment number, which is also the number its login signs in with. */
export const employmentNumberOf = async (
  dispatcher: IdentityDispatcher,
  employmentId: string,
): Promise<string> => {
  const found = await dispatcher.ask<
    { readonly employment?: { readonly employmentNumber?: unknown } },
    { readonly queryName: string; readonly employmentId: string }
  >({ queryName: 'employment.read-employment', employmentId });
  if (found.ok) {
    const number = found.value.employment?.employmentNumber;
    if (typeof number === 'string' && number !== '') return number;
    throw notFound();
  }
  if (found.error.kind === 'forbidden') throw forbidden(found.error.permission);
  throw notFound();
};

/**
 * A setup code for a member with no email address (owner decision 2 Dec 2026): shown once to the
 * administrator, who hands it to the person. Identity decides who may and audits it; Work adds only
 * the tenant: the account is this tenant's member's, never one the caller names.
 */
export const issueSetupCode = async (
  calls: NumberCalls,
  membershipId: string,
): Promise<Record<string, unknown>> => {
  const [account] = await accountsOf(calls.dispatcher, [membershipId]);
  if (account === undefined) throw new NotFoundException('No such membership.');
  const issued = await calls.identity.setupCode(calls.call, account.platformUserId);
  calls.record('setup-code', membershipId, 'issued');
  return {
    membershipId,
    code: issued.code,
    expiresAt: issued.expiresAt,
    organisation: issued.organisation,
    employeeNumber: issued.employeeNumber,
  };
};

/**
 * Let the person who holds this job sign in with its employment number as well: for a login added
 * before employee numbers, or after a rehire gave the job a new number.
 */
export const useEmploymentNumber = async (
  calls: NumberCalls,
  employmentId: string,
): Promise<Record<string, unknown>> => {
  const employeeNumber = await employmentNumberOf(calls.dispatcher, employmentId);
  const holder = await holderOf(calls.dispatcher, employmentId);
  const set = await calls.identity.setEmployeeNumber(
    calls.call,
    holder.platformUserId,
    employeeNumber,
  );
  calls.record('employee-number', employmentId, set.changed ? 'set' : 'unchanged');
  return { employmentId, membershipId: holder.membershipId, employeeNumber, changed: set.changed };
};

/**
 * Undo: the job's login stops signing in with an employee number (owner pick 10 Dec 2026, "Undo
 * employee number"). Only a login that also has an email address: Identity refuses
 * `work.employee_number_required` for one without, whose number is its only sign-in name.
 */
export const stopEmploymentNumber = async (
  calls: NumberCalls,
  employmentId: string,
): Promise<Record<string, unknown>> => {
  const holder = await holderOf(calls.dispatcher, employmentId);
  const set = await calls.identity.setEmployeeNumber(calls.call, holder.platformUserId, null);
  calls.record('employee-number', employmentId, set.changed ? 'removed' : 'unchanged');
  return {
    employmentId,
    membershipId: holder.membershipId,
    employeeNumber: null,
    changed: set.changed,
  };
};

/** Who holds this job's login; 404 `work.employment_has_no_login` when nobody does. */
const holderOf = async (
  dispatcher: IdentityDispatcher,
  employmentId: string,
): Promise<EmploymentLoginEntry> => {
  const holder = unwrapOrThrow(
    await dispatcher.ask<EmploymentLoginEntry | null, EmploymentLogin>({
      queryName: 'identity.employment-login',
      employmentId,
    }),
  );
  if (holder === null) {
    throw new NotFoundException({
      message: 'This job has no login yet.',
      code: 'work.employment_has_no_login',
    });
  }
  return holder;
};

/**
 * A retry of "Add employee login" for a job that already has one: the same address, or (no
 * address) the login with no address holding this job's number. `undefined` for anyone else.
 */
export const retryAnswer = (
  logins: readonly LoginDirectoryEntry[],
  accounts: readonly MemberPlatformAccountEntry[],
  input: AddLoginInput,
  employeeNumber: string,
): Record<string, unknown> | undefined => {
  const wanted = input.email?.trim().toLowerCase();
  const same = logins.find((login) =>
    wanted === undefined
      ? login.email === null && login.employeeNumber?.toLowerCase() === employeeNumber.toLowerCase()
      : login.email?.trim().toLowerCase() === wanted,
  );
  const holder = accounts.find((account) => account.platformUserId === same?.accountId);
  if (same === undefined || holder === undefined) return undefined;
  const pending = same.invitationPending ? 'already-invited' : 'exists';
  return {
    membershipId: holder.membershipId,
    accountId: same.accountId,
    employmentId: input.employmentId,
    login: same.email === null ? 'without-email' : pending,
    emailVerified: same.emailVerified,
    employeeNumber: same.employeeNumber,
    created: false,
  };
};

/** The administrator's side of employment numbers and setup codes, behind `identity.membership.manage`. */
@Injectable()
export class EmployeeNumberLoginsService {
  private readonly checker = new PlatformPermissionChecker();
  private readonly logger = new Logger('EmployeeLogins');

  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityAccountsClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
  ) {}

  /**
   * A setup code: the member administrator, or (owner decision of 2 Dec 2026, "HR gives the code,
   * admins emailed") whoever gives employee logins. Identity then holds the HR officer to logins
   * holding only `work-employee`, and emails the organisation's administrators every code given.
   */
  public async setupCode(request: Request, membershipId: string): Promise<Record<string, unknown>> {
    return issueSetupCode(await this.calls(request, EMPLOYEE_LOGIN), membershipId);
  }

  public async useEmploymentNumber(
    request: Request,
    employmentId: string,
  ): Promise<Record<string, unknown>> {
    // Member administrators only (review of F5, L-3): a number is one more sign-in name.
    return useEmploymentNumber(await this.calls(request, MANAGE), employmentId);
  }

  public async stopEmploymentNumber(
    request: Request,
    employmentId: string,
  ): Promise<Record<string, unknown>> {
    // The same administrators who give one (review of F5, L-3).
    return stopEmploymentNumber(await this.calls(request, MANAGE), employmentId);
  }

  private async calls(request: Request, permission: string): Promise<NumberCalls> {
    if (!(await this.checker.holds(permission))) throw forbidden(permission);
    return {
      dispatcher: this.dispatcher,
      identity: this.identity,
      call: roleCallFor(request, this.limiter),
      record: (action, subject, outcome) => recordLogin(this.logger, action, subject, outcome),
    };
  }
}
