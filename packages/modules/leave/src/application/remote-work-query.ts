import { success, type Query, type QueryHandler } from '@work/kernel';

import { LeavePermissions } from './leave-permissions.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Whether a job has an approved day of work from home on a date (owner, 8 Dec 2026: "work from home
 * must not be a leave type"). Attendance asks it when a clock-in is outside every work site: on an
 * approved day the punch is taken without the site check. Like the two leave reads Attendance
 * calls, it answers yes or no and nothing else: no note, no approver, no claim.
 */
export interface RemoteWorkOn extends Query {
  readonly queryName: 'leave.remote-work-on';
  readonly employmentId: string;
  readonly onDate: string;
}

export interface RemoteWorkOnView {
  readonly approved: boolean;
}

export const remoteWorkOnHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<RemoteWorkOn, RemoteWorkOnView> => ({
  queryName: 'leave.remote-work-on',
  permission: LeavePermissions.read,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      // Asked for exactly: this job, approved, a day at home, this date (security review L-4).
      const approved = await dependencies.stores.claims.list(transaction, {
        employmentIds: [query.employmentId],
        state: 'approved',
        kind: 'remote_work',
        workDate: query.onDate,
        limit: 1,
      });

      return success({ approved: approved.length > 0 });
    }),
});
