import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
} from '@work/kernel';

import {
  createDelegationHandler,
  revokeDelegationHandler,
  type DelegationChanged,
} from './delegation.use-case.js';
import { currentTenant, notFound, refusedBy } from './identity-context.js';
import { IdentityPermissions } from './identity-permissions.js';
import type { IdentityDependencies } from './identity-dependencies.js';

/**
 * An approver's stand-in (owner ask, 6 Dec 2026: "add delegation for the approver if he is not
 * available"; owner decision the same day: only HR or the admin arrange it, never the approver).
 *
 * HR names the approver and the stand-in by their jobs and gives the dates. Underneath it is the
 * delegation this module already keeps, with one agreed scope, so the period, the audit trail and
 * withdrawal are the ones every delegation has. Leave and claims read it when they work out a
 * manager's team: while the cover lasts, the stand-in decides the manager's step for the manager's
 * direct reports, and never their own request.
 */

export const APPROVAL_COVER_SCOPE = 'work.approvals';

const DAY_MS = 86_400_000;
const MAX_COVER_DAYS = 366;
const MAX_LISTED = 200;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ArrangeApprovalCover extends Command {
  readonly commandName: 'identity.arrange-approval-cover';
  readonly approverEmploymentId: string;
  readonly standInEmploymentId: string;
  /** First day covered, `YYYY-MM-DD`. */
  readonly fromDate: string;
  /** Last day covered, `YYYY-MM-DD`, included. */
  readonly toDate: string;
  readonly reason: string;
}

const startOf = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

const validCover = (command: ArrangeApprovalCover) => {
  const failures: { field: string; message: string }[] = [];
  if (!DATE.test(command.fromDate) || Number.isNaN(startOf(command.fromDate).getTime())) {
    failures.push({ field: 'fromDate', message: 'must be a date' });
  }
  if (!DATE.test(command.toDate) || Number.isNaN(startOf(command.toDate).getTime())) {
    failures.push({ field: 'toDate', message: 'must be a date' });
  }
  if (failures.length === 0) {
    const days = (startOf(command.toDate).getTime() - startOf(command.fromDate).getTime()) / DAY_MS;
    if (days > MAX_COVER_DAYS) failures.push({ field: 'toDate', message: 'at most a year' });
  }
  if (command.reason.trim() === '') failures.push({ field: 'reason', message: 'is required' });
  return failures;
};

export const arrangeApprovalCoverHandler = (
  dependencies: IdentityDependencies,
): CommandHandler<ArrangeApprovalCover, DelegationChanged> => ({
  commandName: 'identity.arrange-approval-cover',
  permission: IdentityPermissions.approvalCoverManage,

  validate: validCover,

  handle: async (command) => {
    const [approver, standIn] = await dependencies.unitOfWork.execute(async (transaction) =>
      Promise.all(
        [command.approverEmploymentId, command.standInEmploymentId].map(async (employmentId) =>
          (
            await dependencies.stores.memberships.activeForEmployment(transaction, employmentId)
          ).find((membership) => membership.tenantId === currentTenant()),
        ),
      ),
    );

    if (approver === undefined || standIn === undefined) {
      return refusedBy({
        reason: 'cover_needs_login',
        messageKey: 'identity.rejection.cover_needs_login',
      });
    }

    return createDelegationHandler(dependencies).handle({
      commandName: 'identity.create-delegation',
      delegatorMembershipId: approver.id,
      delegateMembershipId: standIn.id,
      scope: APPROVAL_COVER_SCOPE,
      effectiveFrom: startOf(command.fromDate),
      effectiveTo: new Date(startOf(command.toDate).getTime() + DAY_MS),
      reason: command.reason.trim(),
    });
  },
});

/** One stand-in arrangement, by job rather than by login, for HR's screen. */
export interface ApprovalCoverView {
  readonly delegationId: string;
  readonly approverEmploymentId?: string;
  readonly standInEmploymentId?: string;
  readonly effectiveFrom: Date;
  readonly effectiveTo: Date;
  readonly status: string;
  readonly reason: string;
  readonly version: number;
}

export interface ListApprovalCovers extends Query {
  readonly queryName: 'identity.approval-covers';
}

export const listApprovalCoversHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<ListApprovalCovers, { readonly items: readonly ApprovalCoverView[] }> => ({
  queryName: 'identity.approval-covers',
  permission: IdentityPermissions.approvalCoverManage,

  handle: async () =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.delegations.current(
        transaction,
        APPROVAL_COVER_SCOPE,
        dependencies.clock.now(),
        MAX_LISTED,
      );
      const jobOf = async (membershipId: string): Promise<string | undefined> =>
        (await dependencies.stores.employmentLinks.primaryFor(transaction, membershipId))
          ?.employmentId;
      const items: ApprovalCoverView[] = [];
      for (const cover of found) {
        const approver = await jobOf(cover.delegatorMembershipId);
        const standIn = await jobOf(cover.delegateMembershipId);
        items.push({
          delegationId: cover.id,
          ...(approver === undefined ? {} : { approverEmploymentId: approver }),
          ...(standIn === undefined ? {} : { standInEmploymentId: standIn }),
          effectiveFrom: cover.effectiveFrom,
          effectiveTo: cover.effectiveTo,
          status: cover.status,
          reason: cover.reason,
          version: cover.version,
        });
      }
      return success({ items });
    }),
});

export interface WithdrawApprovalCover extends Command {
  readonly commandName: 'identity.withdraw-approval-cover';
  readonly delegationId: string;
  readonly reason: string;
  readonly expectedVersion: number;
}

/** Ends a stand-in early. Only cover of the approvals scope: any other delegation is not found. */
export const withdrawApprovalCoverHandler = (
  dependencies: IdentityDependencies,
): CommandHandler<WithdrawApprovalCover, DelegationChanged> => ({
  commandName: 'identity.withdraw-approval-cover',
  permission: IdentityPermissions.approvalCoverManage,

  validate: (command) =>
    command.reason.trim() === '' ? [{ field: 'reason', message: 'must state why' }] : [],

  handle: async (command) => {
    const existing = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.stores.delegations.byId(transaction, command.delegationId),
    );

    if (existing?.scope !== APPROVAL_COVER_SCOPE) return notFound('approval cover');

    return revokeDelegationHandler(dependencies).handle({
      commandName: 'identity.revoke-delegation',
      delegationId: command.delegationId,
      reason: command.reason.trim(),
      expectedVersion: command.expectedVersion,
    });
  },
});
