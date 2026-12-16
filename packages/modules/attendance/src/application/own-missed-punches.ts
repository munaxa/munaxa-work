import type { Transaction } from '@work/kernel';

import type { DayExceptionState } from '../domain/attendance-day-state.js';
import { civilDateAt } from '../domain/zoned-time.js';

import { currentActor } from './attendance-context.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import {
  OWN_REQUEST_DAYS,
  OWN_REQUESTS_PER_MONTH,
  isOwnRequest,
  ownRequestsOf,
  type OwnRequestAllowance,
  type OwnRequestView,
} from './own-request-views.js';
import {
  MISSED_PUNCH_DAYS,
  OWN_FIX_DAYS,
  missedPunchesOf,
  ownFixesOf,
  shiftDate,
  type OwnFixView,
  type OwnMissedPunchView,
} from './self-service-views.js';

/**
 * The caller's own missed clock-ins and clock-outs of the last two weeks before today, still open
 * (owner, 9 Dec 2026). Re-checked to be the caller's own rather than trusting the store filter.
 */
export const ownMissedPunches = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
  today: string,
): Promise<readonly OwnMissedPunchView[]> => {
  const exceptions = await dependencies.stores.exceptions.search(transaction, {
    employmentId: own,
    state: 'open',
    fromDate: shiftDate(today, -MISSED_PUNCH_DAYS),
    toDate: shiftDate(today, -1),
    limit: 100,
    offset: 0,
  });
  return missedPunchesOf(exceptions.items.filter((one) => one.employmentId === own));
};

/**
 * The caller's late arrivals and early departures in the range read (owner, 16 Dec 2026). Every
 * state is read; `withPunctuality` keeps the ones that still mark a day. Two kinds a day at most,
 * so a month never comes near the limit.
 */
export const ownPunctuality = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
  range: { readonly fromDate: string; readonly toDate: string },
): Promise<readonly DayExceptionState[]> => {
  const found: DayExceptionState[] = [];

  // One after the other: both reads share the transaction's connection.
  for (const kind of ['late_arrival', 'early_departure']) {
    const page = await dependencies.stores.exceptions.search(transaction, {
      employmentId: own,
      kind,
      fromDate: range.fromDate,
      toDate: range.toDate,
      limit: 200,
      offset: 0,
    });
    found.push(...page.items);
  }
  return found;
};

/**
 * The punches HR fixed on the caller's own days of the last month (employee website, 10 Dec
 * 2026). Only applied corrections; re-checked to be the caller's own rather than trusting the
 * store filter, and stripped of who fixed it and why.
 */
export const ownRecentFixes = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
  today: string,
): Promise<readonly OwnFixView[]> => {
  const applied = await dependencies.stores.corrections.search(transaction, {
    employmentId: own,
    state: 'applied',
    limit: 100,
    offset: 0,
  });
  return ownFixesOf(applied.items, own, shiftDate(today, -OWN_FIX_DAYS)).slice(0, 30);
};

/**
 * The caller's own requests to HR of the last month, and how many this month still allows (owner,
 * 10 Dec 2026). Only requests this signed-in person made about their own employment.
 */
export const ownRequestsAndAllowance = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
  today: string,
  zone: string,
): Promise<{
  readonly ownRequests: readonly OwnRequestView[];
  readonly requestAllowance: OwnRequestAllowance;
}> => {
  const actor = currentActor();
  const found = await dependencies.stores.corrections.search(transaction, {
    employmentId: own,
    limit: 200,
    offset: 0,
  });
  const month = today.slice(0, 7);
  const usedThisMonth = found.items.filter(
    (one) =>
      one.employmentId === own &&
      isOwnRequest(one, actor) &&
      civilDateAt(one.requestedAt, zone).slice(0, 7) === month,
  ).length;

  return {
    ownRequests: ownRequestsOf(found.items, own, actor, shiftDate(today, -OWN_FIX_DAYS)).slice(
      0,
      30,
    ),
    requestAllowance: {
      days: OWN_REQUEST_DAYS,
      perMonth: OWN_REQUESTS_PER_MONTH,
      usedThisMonth,
    },
  };
};
