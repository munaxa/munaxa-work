import type { Transaction } from '@work/kernel';

import type { AttendanceDependencies } from './attendance-dependencies.js';
import {
  MISSED_PUNCH_DAYS,
  missedPunchesOf,
  shiftDate,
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
