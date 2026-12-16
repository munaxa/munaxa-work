import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Environment } from '@work/config';
import {
  IdentityDispatcher,
  unwrapOrThrow,
  type DescribeMember,
  type MemberPlatformAccount,
  type MemberPlatformAccountView,
  type RemoveOutsideMember,
} from '@work/identity';
import type { Request } from 'express';

import { ENVIRONMENT } from '../configuration/environment.provider.js';
import { isOwn, protectedAccounts, refusalFor, refused } from './member-removal.rules.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import {
  MANAGE,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  codeOf,
  roleCallFor,
  roleChangeLogger,
  type WorkRolesLimiter,
} from './work-role-calls.js';
import type { IdentityWorkRolesClient, WorkRoleCall } from './work-roles.client.js';

interface Described {
  readonly employments?: readonly { readonly status: string }[];
}

/**
 * "Remove from company" for an outside person (owner, 16 Dec 2026): somebody who signs in to Work
 * and holds roles, but has no job here, so they are not in Employees.
 *
 * Needs `identity.membership.manage` (sensitive: a second factor). Refused, before anything
 * changes, for oneself, a protected account, an administrator and anybody with a job or the employee
 * role (`member-removal.rules.ts`). Then every Munaxa Work role is taken away in Identity, one by
 * one, so Identity's own rules apply to each and it audits each. Only when all are gone is the Work
 * membership ended (reason kept), which closes their portals and takes them off the list. A refusal
 * part-way leaves the membership as it was, so it can be tried again. A role given in between is
 * taken away after the end too (review L-2). Their account and other Munaxa apps are not touched.
 */
@Injectable()
export class MemberRemovalService {
  private readonly checker = new PlatformPermissionChecker();
  private readonly record = roleChangeLogger();
  private readonly logger = new Logger('WorkMemberRemoval');

  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityWorkRolesClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
    @Optional() @Inject(ENVIRONMENT) private readonly environment?: Environment,
  ) {}

  public async remove(
    request: Request,
    membershipId: string,
    reason: string,
  ): Promise<Record<string, unknown>> {
    if (!(await this.checker.holds(MANAGE))) throw new ForbiddenException(`Requires ${MANAGE}.`);
    const call = roleCallFor(request, this.limiter);
    const account = await this.accountOf(membershipId);
    if (isOwn(request, membershipId, account.platformUserId)) {
      throw refused('work.remove_self', 'You cannot remove yourself from the company.');
    }
    const described = unwrapOrThrow(
      await this.dispatcher.ask<Described, DescribeMember>({
        queryName: 'identity.describe-member',
        membershipId,
      }),
    );
    if ((described.employments ?? []).some((link) => link.status === 'linked')) {
      throw refused(
        'work.remove_has_job',
        'This person has a job here. End their employment instead.',
      );
    }
    const held = await this.identity.memberRoles(call, account.platformUserId);
    const keys = held.roles.map((role) => role.key);
    const refusal = refusalFor(
      { identifier: held.identifier, keys },
      account.platformUserId,
      protectedAccounts(this.environment?.WORK_PROTECTED_ACCOUNTS),
    );
    if (refusal !== undefined) throw refusal;
    await this.takeAll(call, membershipId, account.platformUserId, keys);
    const ended = unwrapOrThrow(
      await this.dispatcher.send<{ status: string }, RemoveOutsideMember>({
        commandName: 'identity.remove-outside-member',
        membershipId,
        reason,
      }),
    );
    const late = await this.identity.memberRoles(call, account.platformUserId);
    await this.takeAll(
      call,
      membershipId,
      account.platformUserId,
      late.roles.map((r) => r.key),
    );
    this.logger.log(
      JSON.stringify({
        event: 'work.member_removed',
        membershipId,
        rolesRemoved: keys,
        identityCorrelationId: call.correlationId,
      }),
    );
    return { membershipId, rolesRemoved: keys, status: ended.status };
  }

  private async takeAll(
    call: WorkRoleCall,
    membershipId: string,
    accountId: string,
    keys: readonly string[],
  ): Promise<void> {
    for (const key of keys) {
      try {
        await this.identity.change('DELETE', call, accountId, key);
        this.record('DELETE', membershipId, key, 'changed:removal', call.correlationId);
      } catch (error: unknown) {
        this.record('DELETE', membershipId, key, `refused:${codeOf(error)}`, call.correlationId);
        throw error;
      }
    }
  }

  /** The member's account, found in this tenant only; the query itself requires `MANAGE`. */
  private async accountOf(membershipId: string): Promise<MemberPlatformAccountView> {
    const found = await this.dispatcher.ask<MemberPlatformAccountView, MemberPlatformAccount>({
      queryName: 'identity.member-platform-account',
      membershipId,
    });
    if (found.ok) return found.value;
    if (found.error.kind === 'forbidden') {
      throw new ForbiddenException(`Requires ${found.error.permission}.`);
    }
    throw new NotFoundException('No such membership.');
  }
}
