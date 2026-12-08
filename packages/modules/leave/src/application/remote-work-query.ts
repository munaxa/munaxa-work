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

/** The most recent approved claims looked at; a day at home is asked for ahead, not years back. */
const RECENT = 500;

export const remoteWorkOnHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<RemoteWorkOn, RemoteWorkOnView> => ({
  queryName: 'leave.remote-work-on',
  permission: LeavePermissions.read,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const approved = await dependencies.stores.claims.list(transaction, {
        employmentIds: [query.employmentId],
        state: 'approved',
        limit: RECENT,
      });

      return success({
        approved: approved.some(
          (claim) => claim.kind === 'remote_work' && claim.workDate === query.onDate,
        ),
      });
    }),
});
