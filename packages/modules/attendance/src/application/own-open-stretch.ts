import type { Transaction } from '@work/kernel';

import { live } from '../domain/pairing.js';
import { civilDateAt } from '../domain/zoned-time.js';

import type { AttendanceDependencies } from './attendance-dependencies.js';
import { attributedDate, policyFor } from './ingest-support.js';

/**
 * Whether the employee is at work right now, and since when (owner test, 15 Dec 2026).
 *
 * The app used to decide this from the last punch it was sent, yesterday's included. An employee
 * who clocked in on Monday and forgot to clock out was still "at work" on Tuesday: the app offered
 * "Clock out" first, and counted the hours from Monday's clock-in into Tuesday (31 h 18 min).
 *
 * The answer now comes from the same rule that dates the next punch (`attributedDate`): a
 * clock-out made now would belong to this date, and that date ends on a clock-in with nothing
 * after it closing it. So a real overnight shift, or work through midnight within the policy's
 * longest interval, is still open on the morning after; a clock-in forgotten yesterday is not,
 * and stays a missed clock-out for HR (or the employee's own request) to fix.
 */
export interface OwnOpenStretch {
  /** The clock-in that is still open. */
  readonly openSince: Date;
  /** The attendance date it belongs to: today, or yesterday for a shift through midnight. */
  readonly openDate: string;
}

export const ownOpenStretch = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
  zone: string,
): Promise<OwnOpenStretch | undefined> => {
  const now = dependencies.clock.now();
  const policy = await policyFor(transaction, dependencies, civilDateAt(now, zone));
  const openDate = await attributedDate(transaction, dependencies, {
    employmentId: own,
    kind: 'clock_out',
    occurredAt: now,
    zone,
    maxIntervalMinutes: policy.maxIntervalMinutes,
  });
  // Re-checked rather than trusted: an access decision should not rest on a store filter.
  const events = live(
    (await dependencies.stores.events.forDay(transaction, own, openDate)).filter(
      (event) => event.employmentId === own,
    ),
  );
  const last = events[events.length - 1];

  if (last === undefined || last.kind === 'clock_out') return undefined;

  const openSince = [...events].reverse().find((event) => event.kind === 'clock_in');

  return openSince === undefined ? undefined : { openSince: openSince.occurredAt, openDate };
};
