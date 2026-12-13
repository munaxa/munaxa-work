import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
} from '@work/kernel';

import { EmploymentLink } from '../domain/employment-link.js';
import { TenantMembership } from '../domain/tenant-membership.js';
import { isActingMembership } from '../domain/identity-vocabulary.js';

import { notFound, originOfCurrentRequest } from './identity-context.js';
import { IdentityPermissions } from './identity-permissions.js';
import type { IdentityDependencies } from './identity-dependencies.js';

/**
 * The rest of "Add employee login" (walkthrough C-1, ADR-0082): withdrawing it in Work, and the job
 * card's read. Kept beside `employee-login.use-case.ts`, which adds it.
 */

export interface WithdrawEmployeeLogin extends Command {
  readonly commandName: 'identity.withdraw-employee-login';
  readonly membershipId: string;
}

export interface EmployeeLoginWithdrawn {
  readonly membershipId: string;
  readonly linksEnded: number;
  readonly membershipEnded: boolean;
}

const WITHDRAWN = 'employee login withdrawn';

/**
 * The Work half of withdrawing an unused login (S2-7): the API has already withdrawn it at
 * Identity, which refuses once the person has chosen a password. In one transaction every job
 * the membership holds is unlinked and the membership ends, so the employment has no holder and
 * a corrected address can be added. Repeating it changes nothing.
 */
export const withdrawEmployeeLoginHandler = (
  dependencies: IdentityDependencies,
): CommandHandler<WithdrawEmployeeLogin, EmployeeLoginWithdrawn> => ({
  commandName: 'identity.withdraw-employee-login',
  permission: IdentityPermissions.employeeLoginManage,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const state = await dependencies.stores.memberships.byId(transaction, command.membershipId);
      if (state === undefined) return notFound('membership');
      const origin = originOfCurrentRequest();
      const now = dependencies.clock.now();
      let linksEnded = 0;
      for (const existing of await dependencies.stores.employmentLinks.forMembership(
        transaction,
        state.id,
      )) {
        if (existing.status !== 'linked') continue;
        const held = EmploymentLink.rehydrate(existing);
        if (!held.unlink(WITHDRAWN, origin, now).ok) continue;
        await dependencies.stores.employmentLinks.update(
          transaction,
          held.snapshot(),
          existing.version,
        );
        transaction.collect(held.pullEvents());
        linksEnded += 1;
      }
      const membership = TenantMembership.rehydrate(state);
      const ended = state.status !== 'ended' && membership.end(WITHDRAWN, origin, now).ok;
      if (ended) {
        await dependencies.stores.memberships.update(
          transaction,
          membership.snapshot(),
          state.version,
        );
        transaction.collect(membership.pullEvents());
      }
      return success({ membershipId: state.id, linksEnded, membershipEnded: ended });
    }),
});

export interface EmploymentLogin extends Query {
  readonly queryName: 'identity.employment-login';
  readonly employmentId: string;
}

export interface EmploymentLoginEntry {
  readonly membershipId: string;
  readonly platformUserId: string;
  /** `active`, or `suspended` / `ended` for a holder who still holds the job (I-β). */
  readonly membershipStatus: string;
}

/**
 * Who signs in as this job, for the job card (admin screens): the membership live-linked to one
 * employment of this tenant, with its status (a suspended or ended holder still holds the job,
 * Addendum 3, I-β), and its Identity account, or nothing. Guarded by
 * `identity.membership.read`, like the member list it summarises; an employment of another
 * tenant, or none, answers nothing.
 */
export const employmentLoginHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<EmploymentLogin, EmploymentLoginEntry | null> => ({
  queryName: 'identity.employment-login',
  permission: IdentityPermissions.membershipRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const holder = await dependencies.stores.memberships.holderOfEmployment(
        transaction,
        query.employmentId,
      );
      if (holder === undefined) return success(null);
      const user = await dependencies.stores.users.byId(transaction, holder.workforceUserId);
      return success(
        user === undefined
          ? null
          : {
              membershipId: holder.id,
              platformUserId: user.platformUserId,
              membershipStatus: holder.status,
            },
      );
    }),
});

/** At most this many employments in one question. */
export const MAX_LOGIN_COVERAGE = 200;

export interface EmploymentsWithLogin extends Query {
  readonly queryName: 'identity.employments-with-login';
  readonly employmentIds: readonly string[];
}

/**
 * Which of these employments have a login (owner, 13 Dec 2026: Home's "Without a login"). Answers
 * ids only, under `identity.membership.read` like the job card's "Signs in as"; another tenant's
 * employments are never linked here and so never answered.
 */
export const employmentsWithLoginHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<EmploymentsWithLogin, { readonly withLogin: readonly string[] }> => ({
  queryName: 'identity.employments-with-login',
  permission: IdentityPermissions.membershipRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const asked = [...new Set(query.employmentIds)].slice(0, MAX_LOGIN_COVERAGE);
      return success({
        withLogin: await dependencies.stores.memberships.heldEmployments(transaction, asked),
      });
    }),
});

export interface AccountMembership extends Query {
  readonly queryName: 'identity.account-membership';
  readonly platformUserId: string;
}

/**
 * Whether an Identity account is an active member of this tenant: the API asks before it undoes
 * Identity's half of a refused add (review 02 Addendum 1, A1-6), so it never withdraws an account
 * another request has meanwhile made a member here.
 */
export const accountMembershipHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<AccountMembership, { readonly membershipId: string } | null> => ({
  queryName: 'identity.account-membership',
  permission: IdentityPermissions.employeeLoginManage,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const user = await dependencies.stores.users.byPlatformUserId(
        transaction,
        query.platformUserId,
      );
      if (user === undefined) return success(null);
      const membership = await dependencies.stores.memberships.byUser(transaction, user.id);
      return success(
        membership === undefined || !isActingMembership(membership.status)
          ? null
          : { membershipId: membership.id },
      );
    }),
});
