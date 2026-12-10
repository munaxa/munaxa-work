import type { Transaction } from '@work/kernel';

import type { AttendanceDependencies } from './attendance-dependencies.js';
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
