import { success, type Query, type QueryHandler } from '@work/kernel';

import { APPROVAL_COVER_SCOPE, holderOfMainJob } from './approval-cover.use-case.js';
import { IdentityPermissions } from './identity-permissions.js';
import type { IdentityDependencies } from './identity-dependencies.js';

export interface ApprovalCoverForJob extends Query {
  readonly queryName: 'identity.approval-cover-for-job';
  /** The approver's main job. */
  readonly approverEmploymentId: string;
  readonly atInstant: Date;
}

/** Who stands in for one approver at one instant, by job, and until when (end excluded). */
export interface ApprovalCoverForJobView {
  readonly standInEmploymentId?: string;
  readonly effectiveTo?: Date;
}

/**
 * The stand-in covering one approver right now (owner, 13 Dec 2026: an employee's request step
 * reads "X (standing in for Y)"). One job in, at most one job out: never a list of covers. Asked
 * by the self-service read for the caller's own line manager only, under a service grant.
 */
export const approvalCoverForJobHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<ApprovalCoverForJob, ApprovalCoverForJobView> => ({
  queryName: 'identity.approval-cover-for-job',
  permission: IdentityPermissions.delegationRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const approver = await holderOfMainJob(dependencies, transaction, query.approverEmploymentId);
      if (approver === undefined) return success({});
      const at = query.atInstant.getTime();
      const cover = (
        await dependencies.stores.delegations.forDelegator(transaction, approver)
      ).find(
        (one) =>
          one.scope === APPROVAL_COVER_SCOPE &&
          one.status !== 'revoked' &&
          one.effectiveFrom.getTime() <= at &&
          one.effectiveTo.getTime() > at,
      );
      if (cover === undefined) return success({});
      const standIn = await dependencies.stores.employmentLinks.primaryFor(
        transaction,
        cover.delegateMembershipId,
      );
      return success({
        ...(standIn === undefined ? {} : { standInEmploymentId: standIn.employmentId }),
        effectiveTo: cover.effectiveTo,
      });
    }),
});
