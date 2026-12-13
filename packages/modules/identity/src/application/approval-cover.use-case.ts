import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type Transaction,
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

/** Minutes the zone is ahead of UTC at an instant. An unknown zone counts as UTC. */
const offsetMinutes = (instant: Date, timeZone: string): number => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(instant);
    const part = (type: string): number =>
      Number(parts.find((one) => one.type === type)?.value ?? 0);
    const wall = Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
    );
    return Math.round((wall - instant.getTime()) / 60_000);
  } catch {
    return 0;
  }
};

/**
 * Midnight at the start of a day in the company's time zone (security review L-1): a stand-in for
 * 7 December starts at 00:00 in Amman, not at 03:00. Corrected once for a zone change that day.
 */
export const midnightIn = (date: string, timeZone: string): Date => {
  const utc = startOf(date).getTime();
  const first = utc - offsetMinutes(new Date(utc), timeZone) * 60_000;
  return new Date(utc - offsetMinutes(new Date(first), timeZone) * 60_000);
};

/** The calendar day an instant falls on in the zone, `YYYY-MM-DD`. */
const dayIn = (instant: Date, timeZone: string): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(instant);
  } catch {
    return instant.toISOString().slice(0, 10);
  }
};

const nextDay = (date: string): string =>
  new Date(startOf(date).getTime() + DAY_MS).toISOString().slice(0, 10);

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
        [command.approverEmploymentId, command.standInEmploymentId].map((employmentId) =>
          holderOfMainJob(dependencies, transaction, employmentId),
        ),
      ),
    );

    if (approver === undefined || standIn === undefined) {
      return refusedBy({
        reason: 'cover_needs_login',
        messageKey: 'identity.rejection.cover_needs_login',
      });
    }

    const { timeZone } = await dependencies.settings.settingsFor(currentTenant());
    return createDelegationHandler(dependencies).handle({
      commandName: 'identity.create-delegation',
      delegatorMembershipId: approver,
      delegateMembershipId: standIn,
      scope: APPROVAL_COVER_SCOPE,
      effectiveFrom: midnightIn(command.fromDate, timeZone),
      effectiveTo: midnightIn(nextDay(command.toDate), timeZone),
      reason: command.reason.trim(),
    });
  },
});

/**
 * The member whose live, main job this is, in this company. Cover follows the member's main job,
 * which is what Leave reads as their team (security review L-2), so another job is refused.
 */
export const holderOfMainJob = async (
  dependencies: IdentityDependencies,
  transaction: Transaction,
  employmentId: string,
): Promise<string | undefined> => {
  const holders = await dependencies.stores.memberships.activeForEmployment(
    transaction,
    employmentId,
  );
  for (const membership of holders.filter((one) => one.tenantId === currentTenant())) {
    const main = await dependencies.stores.employmentLinks.primaryFor(transaction, membership.id);
    if (main?.employmentId === employmentId) return membership.id;
  }
  return undefined;
};

export interface ApprovalCoverCandidates extends Query {
  readonly queryName: 'identity.approval-cover-candidates';
  /** Up to 100 jobs, as HR's picker lists them. */
  readonly employmentIds: readonly string[];
}

/**
 * Of the jobs asked about, the ones that can take part in a stand-in: the main job of a login in
 * this company (owner, 7 Dec 2026: the picker offered people without a login and every choice was
 * refused afterwards). Keyed by the jobs given, never a list of who works here.
 */
export const approvalCoverCandidatesHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<ApprovalCoverCandidates, { readonly employmentIds: readonly string[] }> => ({
  queryName: 'identity.approval-cover-candidates',
  permission: IdentityPermissions.approvalCoverManage,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const asked = [...new Set(query.employmentIds)].slice(0, MAX_CANDIDATES);
      const held: string[] = [];
      for (const employmentId of asked) {
        if ((await holderOfMainJob(dependencies, transaction, employmentId)) !== undefined) {
          held.push(employmentId);
        }
      }
      return success({ employmentIds: held });
    }),
});

const MAX_CANDIDATES = 100;

/** One stand-in arrangement, by job rather than by login, for HR's screen. */
export interface ApprovalCoverView {
  readonly delegationId: string;
  readonly approverEmploymentId?: string;
  readonly standInEmploymentId?: string;
  readonly effectiveFrom: Date;
  readonly effectiveTo: Date;
  /** First and last day covered, in the company's time zone, as HR typed them. */
  readonly fromDate: string;
  readonly toDate: string;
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
      const { timeZone } = await dependencies.settings.settingsFor(currentTenant());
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
          fromDate: dayIn(cover.effectiveFrom, timeZone),
          toDate: dayIn(new Date(cover.effectiveTo.getTime() - 1), timeZone),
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
