import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import {
  IdentityDispatcher,
  unwrapOrThrow,
  type AddEmployeeLogin,
  type EmployeeLoginAdded,
  type EmployeeLoginWithdrawn,
  type EmploymentLogin,
  type EmploymentLoginEntry,
  type MemberPlatformAccountEntry,
  type MemberPlatformAccounts,
  type WithdrawEmployeeLogin,
} from '@work/identity';
import { currentContext, type PlatformPrincipal } from '@work/kernel';
import type { Request } from 'express';

import {
  type AddLoginInput,
  alreadyInUse,
  forbidden,
  hasAnotherLogin,
  isCaller,
  isUniqueViolation,
  principalOf,
  sameAddress,
  signInOf,
  unused,
  unwrap,
} from './employee-logins.refusals.js';
import { IdentityAccountsClient, type AddedLogin } from './identity-accounts.client.js';
import { PlatformPermissionChecker } from './permission-checker.js';

export type { AddLoginInput } from './employee-logins.refusals.js';
import {
  MANAGE,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  roleCallFor,
  type WorkRolesLimiter,
} from './work-role-calls.js';

/** The role every new employee login starts with; anything more is given on the roles screen. */
export const EMPLOYEE_ROLE = 'work-employee';

/**
 * "Add employee login" and the member list's sign-in details (walkthrough C-1; ADR-0082).
 *
 * One guarded flow for a company administrator holding `identity.membership.manage` (a sensitive
 * permission, so a second factor): the employment must exist in this tenant; Identity adds the
 * sign-in in the tenant's own Identity organisation with `work-employee` and emails the person a
 * link to choose their password; then Work, in one transaction, admits that account, links it to
 * the employment and opens the employee portal. Each step is idempotent, so a retry after any
 * failure finishes the job and duplicates nothing.
 *
 * Security review 02: never the caller's own account, and only an account nobody uses yet (S2-2);
 * Work's refusal undoes Identity's half (S2-6); withdrawing ends the login in Work too (S2-7).
 */
@Injectable()
export class EmployeeLoginsService {
  private readonly checker = new PlatformPermissionChecker();
  private readonly logger = new Logger('EmployeeLogins');

  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityAccountsClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
  ) {}

  public async add(request: Request, input: AddLoginInput): Promise<Record<string, unknown>> {
    if (!(await this.checker.holds(MANAGE))) throw forbidden(MANAGE);
    const call = roleCallFor(request, this.limiter);
    const principal = principalOf(request);
    if (sameAddress(principal?.email, input.email)) throw isCaller();
    await this.employmentExists(input.employmentId);

    const existing = await this.existingLogin(call, input);
    if (existing !== undefined) return existing;

    const added = await this.identity.addLogin(call, { ...input, role: EMPLOYEE_ROLE });
    await this.refuseTaken(call, added, principal, input.employmentId);
    const joined = await this.join(call, added, input.employmentId);
    this.record('add', input.employmentId, added.result);
    return {
      membershipId: joined.membershipId,
      accountId: added.accountId,
      employmentId: input.employmentId,
      login: added.result,
      emailVerified: added.emailVerified,
      role: EMPLOYEE_ROLE,
      created: added.created || joined.changed,
    };
  }

  /** The caller's own account, or one somebody already uses, is refused and undone (S2-2). */
  private async refuseTaken(
    call: ReturnType<typeof roleCallFor>,
    added: AddedLogin,
    principal: PlatformPrincipal | undefined,
    employmentId: string,
  ): Promise<void> {
    const own = added.accountId === principal?.platformUserId;
    if (!own && unused(added)) return;
    await this.undo(call, added);
    this.record('add', employmentId, 'refused');
    throw own ? isCaller() : alreadyInUse();
  }

  /** Work's half, in one transaction; a refusal undoes what this request did at Identity. */
  private async join(
    call: ReturnType<typeof roleCallFor>,
    added: AddedLogin,
    employmentId: string,
  ): Promise<EmployeeLoginAdded> {
    try {
      return unwrap(
        await this.dispatcher.send<EmployeeLoginAdded, AddEmployeeLogin>({
          commandName: 'identity.add-employee-login',
          platformUserId: added.accountId,
          employmentId,
        }),
      );
    } catch (error: unknown) {
      await this.undo(call, added);
      this.record('add', employmentId, 'refused');
      if (isUniqueViolation(error)) throw hasAnotherLogin();
      throw error;
    }
  }

  public async resend(request: Request, membershipId: string): Promise<Record<string, unknown>> {
    if (!(await this.checker.holds(MANAGE))) throw forbidden(MANAGE);
    const call = roleCallFor(request, this.limiter);
    const [account] = await this.accountsOf([membershipId]);
    if (account === undefined) throw new NotFoundException('No such membership.');
    await this.identity.resendInvitation(call, account.platformUserId);
    this.record('resend', membershipId, 'sent');
    return { membershipId, invitation: 'sent' };
  }

  public async withdraw(request: Request, membershipId: string): Promise<Record<string, unknown>> {
    if (!(await this.checker.holds(MANAGE))) throw forbidden(MANAGE);
    const call = roleCallFor(request, this.limiter);
    const [account] = await this.accountsOf([membershipId]);
    if (account === undefined) throw new NotFoundException('No such membership.');
    const withdrawn = await this.identity.withdrawInvitation(call, account.platformUserId);
    const ended = unwrapOrThrow(
      await this.dispatcher.send<EmployeeLoginWithdrawn, WithdrawEmployeeLogin>({
        commandName: 'identity.withdraw-employee-login',
        membershipId,
      }),
    );
    this.record('withdraw', membershipId, 'withdrawn');
    return {
      membershipId,
      invitation: 'withdrawn',
      rolesRemoved: withdrawn.rolesRemoved,
      membershipEnded: ended.membershipEnded,
      linksEnded: ended.linksEnded,
    };
  }

  /** Whether this job has a login, and whose, for the job card ("Signs in as …"). */
  public async employmentLogin(
    request: Request,
    employmentId: string,
  ): Promise<Record<string, unknown>> {
    const holder = unwrapOrThrow(
      await this.dispatcher.ask<EmploymentLoginEntry | null, EmploymentLogin>({
        queryName: 'identity.employment-login',
        employmentId,
      }),
    );
    if (holder === null) return { employmentId, hasLogin: false };
    const [login] = await this.identity.directory(roleCallFor(request, this.limiter), [
      holder.platformUserId,
    ]);
    return {
      employmentId,
      hasLogin: true,
      membershipId: holder.membershipId,
      ...signInOf(login),
    };
  }

  /**
   * Takes back what this request did at Identity when Work will not finish it (S2-2, S2-6): an
   * account it made is withdrawn (links revoked, roles removed); a role it gave an account that
   * already existed is removed. Best effort: the refusal stands either way, and a failure is
   * logged for the operator.
   */
  private async undo(call: ReturnType<typeof roleCallFor>, added: AddedLogin): Promise<void> {
    try {
      if (added.created) await this.identity.withdrawInvitation(call, added.accountId);
      else if (added.roleChanged === true) {
        await this.identity.change('DELETE', call, added.accountId, EMPLOYEE_ROLE);
      }
    } catch {
      this.record('undo', added.accountId, 'failed');
    }
  }

  /** Sign-in address, name and invitation state of up to 100 members of this tenant. */
  public async directory(
    request: Request,
    membershipIds: readonly string[],
  ): Promise<Record<string, unknown>> {
    const accounts = await this.accountsOf(membershipIds);
    const call = roleCallFor(request, this.limiter);
    const logins = await this.identity.directory(
      call,
      accounts.map((account) => account.platformUserId),
    );
    const byAccount = new Map(logins.map((login) => [login.accountId, login]));
    return {
      members: accounts.map((account) => ({
        membershipId: account.membershipId,
        membershipStatus: account.status,
        ...signInOf(byAccount.get(account.platformUserId)),
      })),
    };
  }

  private async employmentExists(employmentId: string): Promise<void> {
    const found = await this.dispatcher.ask({
      queryName: 'employment.read-employment',
      employmentId,
    });
    if (found.ok) return;
    if (found.error.kind === 'forbidden') throw forbidden(found.error.permission);
    throw new NotFoundException({
      message: 'No such employment.',
      code: 'work.employment_not_found',
    });
  }

  /**
   * The login this employment already has, when it is for the same address: a retry answers what
   * the first request made. A login for a different address is refused before Identity is asked,
   * so no account is made and no email is sent for a request that cannot finish.
   */
  private async existingLogin(
    call: ReturnType<typeof roleCallFor>,
    input: AddLoginInput,
  ): Promise<Record<string, unknown> | undefined> {
    const holders = await this.dispatcher.ask<
      readonly { readonly id: string }[],
      { readonly queryName: string; readonly employmentId: string }
    >({
      queryName: 'identity.active-memberships-for-employment',
      employmentId: input.employmentId,
    });
    const ids = unwrapOrThrow(holders).map((holder) => holder.id);
    if (ids.length === 0) return undefined;
    const accounts = await this.accountsOf(ids);
    const logins = await this.identity.directory(
      call,
      accounts.map((account) => account.platformUserId),
    );
    const wanted = input.email.trim().toLowerCase();
    const same = logins.find((login) => login.email.trim().toLowerCase() === wanted);
    const holder = accounts.find((account) => account.platformUserId === same?.accountId);
    if (same === undefined || holder === undefined) throw hasAnotherLogin();
    return {
      membershipId: holder.membershipId,
      accountId: same.accountId,
      employmentId: input.employmentId,
      login: same.invitationPending ? 'already-invited' : 'exists',
      emailVerified: same.emailVerified,
      role: EMPLOYEE_ROLE,
      created: false,
    };
  }

  private async accountsOf(
    membershipIds: readonly string[],
  ): Promise<readonly MemberPlatformAccountEntry[]> {
    return unwrapOrThrow(
      await this.dispatcher.ask<readonly MemberPlatformAccountEntry[], MemberPlatformAccounts>({
        queryName: 'identity.member-platform-accounts',
        membershipIds,
      }),
    );
  }

  /** Work's own record of the request; the correlation id joins it to Identity's audit. */
  private record(action: string, subject: string, outcome: string): void {
    const context = currentContext();
    this.logger.log(
      JSON.stringify({
        event: 'work.employee_login',
        action,
        subject,
        outcome,
        tenantId: context !== undefined && 'tenantId' in context ? context.tenantId : undefined,
        correlationId: context?.correlationId,
      }),
    );
  }
}
