import type { AttendanceDashboardView } from '@work/attendance/contracts';
import type { LeaveDashboardView } from '@work/leave/contracts';

import { apiRead } from './api-request';
import type { RailCounts } from './shell-session';

/**
 * The three counts beside the rail's items (6 Dec 2026 menu): decisions waiting for the person,
 * attendance exceptions still open today, and leave requests waiting for an answer.
 *
 * Each is read only when the person holds the permission its read needs, so nobody is refused
 * three times on every page, and each is the server's own figure — the same dashboards Home and the
 * screens themselves show. A read that does not answer leaves its count out rather than showing a
 * zero, because "nothing waiting" and "could not tell" are not the same thing.
 */

interface Waiting {
  readonly total: number;
}

const whenHeld = <TValue>(
  grants: ReadonlySet<string>,
  permission: string,
  read: () => Promise<TValue | undefined>,
): Promise<TValue | undefined> => (grants.has(permission) ? read() : Promise.resolve(undefined));

export const loadRailCounts = async (
  grants: readonly string[] | undefined,
  onDate: string,
): Promise<RailCounts> => {
  const held = new Set(grants ?? []);
  const [approvals, attendance, leave] = await Promise.all([
    whenHeld(held, 'workflow.approval.read-own', () =>
      apiRead<Waiting>('/workflow/approvals/pending?page=1&size=1'),
    ),
    whenHeld(held, 'attendance.read', () =>
      apiRead<AttendanceDashboardView>(`/attendance/dashboard?onDate=${onDate}`),
    ),
    whenHeld(held, 'leave.read', () => apiRead<LeaveDashboardView>('/leave/dashboard')),
  ]);
  return {
    ...(approvals === undefined ? {} : { approvals: approvals.total }),
    ...(attendance === undefined ? {} : { attendance: attendance.openExceptions }),
    ...(leave === undefined ? {} : { leave: leave.pendingApprovals }),
  };
};
