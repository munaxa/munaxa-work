import type { Transaction } from '@work/kernel';

import type { PortionRequest } from '../domain/duration.js';
import type { LeaveRequestState } from '../domain/leave-request-state.js';
import { isoOf } from '../domain/leave-year.js';
import type { LeaveResult } from '../domain/leave-rejection.js';
import type { LeaveDependencies } from './leave-dependencies.js';
import { planRequest, type Plan } from './request-planning.js';

/**
 * The policy and balance checks again for a request already stored, as it stands now: at sending
 * and at every approval (security review, 7 Dec 2026). The request's own part days and hours are
 * passed back in, so an hourly request is weighed as its hours and not as a whole day, and its own
 * minutes are never counted as waiting against itself.
 */
export const replanStored = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  request: LeaveRequestState,
): Promise<LeaveResult<Plan>> => {
  const days = await dependencies.stores.requestDays.forRequest(transaction, request.id);
  const portions: PortionRequest[] = days
    .filter((day) => day.portion !== 'full_day')
    .map((day) => ({
      onDate: day.onDate,
      portion: day.portion,
      ...(day.startLocal === undefined ? {} : { startLocal: day.startLocal }),
      ...(day.endLocal === undefined ? {} : { endLocal: day.endLocal }),
    }));

  return planRequest(transaction, dependencies, {
    employmentId: request.employmentId,
    leaveTypeId: request.leaveTypeId,
    fromDate: request.fromDate,
    toDate: request.toDate,
    portions,
    hasAttachment: request.attachmentReference !== undefined,
    today: isoOf(dependencies.clock.now()),
    requestId: request.id,
  });
};
