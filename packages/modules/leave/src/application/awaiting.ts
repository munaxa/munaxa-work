import { stepAwaiting } from '../domain/leave-vocabulary.js';
import type { LeaveRequestView } from '../contracts/views.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Which approval step each undecided request waits on, so a screen offers Approve and Reject only
 * to the person whose turn it is, and says who it is waiting for otherwise.
 *
 * Only requests with named steps that are still `pending_approval` are looked up; the rest come
 * back unchanged. The decisions are counted, never trusted from a caller.
 */
export const withAwaiting = async (
  dependencies: LeaveDependencies,
  views: readonly LeaveRequestView[],
): Promise<readonly LeaveRequestView[]> => {
  const stepped = views.filter(
    (view) => view.state === 'pending_approval' && (view.approvalSteps?.length ?? 0) > 0,
  );

  if (stepped.length === 0) return views;

  const counts = await dependencies.unitOfWork.execute(async (transaction) => {
    const { decisions } = dependencies.stores;

    // One grouped count for the whole list when the store offers it; a team list used to cost one
    // read per waiting request.
    if (decisions.countsFor !== undefined) {
      const counted = await decisions.countsFor(
        transaction,
        stepped.map((view) => view.leaveRequestId),
      );

      return new Map(
        stepped.map((view) => [view.leaveRequestId, counted.get(view.leaveRequestId) ?? 0]),
      );
    }

    const found = new Map<string, number>();

    for (const view of stepped) {
      const decided = await decisions.forRequest(transaction, view.leaveRequestId);
      found.set(view.leaveRequestId, decided.length);
    }
    return found;
  });

  return views.map((view) => {
    const count = counts.get(view.leaveRequestId);
    const awaiting =
      count === undefined ? undefined : stepAwaiting(view.approvalSteps ?? [], count);

    return awaiting === undefined ? view : { ...view, awaiting };
  });
};
