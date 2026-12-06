import { success, type Command, type CommandHandler } from '@work/kernel';

import { LeaveEvents, leaveEvent } from '../domain/leave-events.js';
import { LeavePolicy, REVISABLE_LIMITS, type LimitRevision } from '../domain/leave-policy.js';
import { notFound, originOfCurrentRequest, refusedBy } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Changing the limits a new request is checked against (owner ask 6 Dec 2026). Behind
 * `leave.policy.manage`, which only the organisation administrator and the HR manager hold.
 * Approved requests do not change; waiting ones are checked again when decided (review L-3).
 * Accrual and carry-over are not changed here.
 */
export interface ReviseLeavePolicyLimits extends Command {
  readonly commandName: 'leave.revise-policy-limits';
  readonly leavePolicyId: string;
  readonly expectedVersion: number;
  readonly limits: LimitRevision;
}

export interface LeavePolicyLimitsRevised {
  readonly leavePolicyId: string;
  readonly version: number;
}

export const reviseLeavePolicyLimitsHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<ReviseLeavePolicyLimits, LeavePolicyLimitsRevised> => ({
  commandName: 'leave.revise-policy-limits',
  permission: LeavePermissions.policyManage,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.policies.byId(transaction, command.leavePolicyId);

      if (found === undefined) return notFound<LeavePolicyLimitsRevised>('leave policy');

      const revised = LeavePolicy.rehydrate(found).reviseLimits(command.limits);

      if (!revised.ok) return refusedBy<LeavePolicyLimitsRevised>(revised.error);

      await dependencies.stores.policies.update(
        transaction,
        revised.value,
        command.expectedVersion,
      );
      // Who changed which limits, before and after, for the audit trail (security review L-4).
      transaction.collect([
        leaveEvent(
          LeaveEvents.policyLimitsRevised,
          { aggregateType: 'leave_policy', aggregateId: found.id },
          { before: limitsOf(found), after: limitsOf(revised.value) },
          originOfCurrentRequest(),
          dependencies.clock.now(),
        ),
      ]);
      return success({ leavePolicyId: found.id, version: command.expectedVersion + 1 });
    }),
});

/** The limits a revision can change, as they stand. Numbers only: nothing about anybody. */
const limitsOf = (state: object): Record<string, number | null> =>
  Object.fromEntries(
    REVISABLE_LIMITS.map((field) => {
      const value = (state as Record<string, unknown>)[field];
      return [field, typeof value === 'number' ? value : null];
    }),
  );
