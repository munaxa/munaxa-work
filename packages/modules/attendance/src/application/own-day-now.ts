import type { Transaction } from '@work/kernel';

import type { AttendanceDayState } from '../domain/attendance-day-state.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import { recalculateOne } from './recalculate.use-case.js';
import {
  currentPunches,
  ownDayView,
  withPunchTimes,
  type OwnDayView,
} from './self-service-views.js';

/**
 * An employee's own day, worked out at once (owner test, 8 Dec 2026: a clock in then a clock out in
 * the app did not show on "My attendance", because nothing ran the reconciliation that turns
 * punches into the day's times).
 */

/**
 * Recalculates one employment's day right away, when it exists. Reports whether it worked; a day
 * that cannot be calculated (no policy in force, a refusal) stays marked stale, as before.
 */
export const recalculateDayNow = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  employmentId: string,
  attendanceDate: string,
): Promise<boolean> => {
  const state = await dependencies.stores.days.byDate(transaction, employmentId, attendanceDate);

  if (state === undefined) return false;
  const outcome = await recalculateOne(transaction, dependencies, state);

  return outcome.ok;
};

/**
 * The punch's day straight after the punch: in its own transaction, after the punch committed, and
 * never in the punch's way. A failure leaves the day marked stale for the reconciliation.
 */
export const recalculateOwnDay = async (
  dependencies: AttendanceDependencies,
  own: string,
  attendanceDate: string,
): Promise<void> => {
  try {
    await dependencies.unitOfWork.execute((transaction) =>
      recalculateDayNow(transaction, dependencies, own, attendanceDate),
    );
  } catch {
    // The punch is recorded; the day is calculated by the next reconciliation instead.
  }
};

/**
 * The caller's own days in date order. A day not calculated yet shows the times its own punches
 * give, so a clock in and out is never missing from the screen.
 */
export const ownDaysOf = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
  items: readonly AttendanceDayState[],
): Promise<OwnDayView[]> => {
  // Re-checked rather than trusted: an access decision should not rest on a store filter.
  const owned = items
    .filter((day) => day.employmentId === own)
    .sort((left, right) => left.attendanceDate.localeCompare(right.attendanceDate));
  const days: OwnDayView[] = [];

  for (const day of owned) {
    if (day.calculatedAt !== undefined) {
      days.push(ownDayView(day));
      continue;
    }
    const events = await dependencies.stores.events.forDay(transaction, own, day.attendanceDate);

    days.push(withPunchTimes(ownDayView(day), currentPunches(events, own)));
  }
  return days;
};
