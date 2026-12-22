import type { Transaction } from '@work/kernel';

import { definedOnly } from '../domain/attendance-aggregate.js';
import type { AttendanceDayState } from '../domain/attendance-day-state.js';
import type { LeaveOverlay, LeavePiece } from '../domain/calculation.js';
import { selfReportedLate, wasTimedByServer, type TimeEventState } from '../domain/time-event.js';
import type { PairableEvent } from '../domain/pairing.js';
import { addDays } from '../domain/attendance-vocabulary.js';

import type { AttendanceDependencies } from './attendance-dependencies.js';
import type { LeaveCoverage } from './cross-module-ports.js';

/** What a day's calculation reads besides the rules: events, employment, the week, and leave. */

/**
 * An event, as the calculation reads it: with when it arrived and whether its time was the server's.
 * The server's receipt stands in for the punch's own time only when the client's clock was
 * disbelieved, and that is worth a word to a human (audit C-1).
 */
export const pairable = (event: TimeEventState, toleranceSeconds: number): PairableEvent => ({
  id: event.id,
  kind: event.kind,
  occurredAt: event.occurredAt,
  receivedAt: event.receivedAt,
  source: event.source,
  timedByServer: wasTimedByServer(event),
  ...(selfReportedLate(event, toleranceSeconds)
    ? { selfReportedSkewSeconds: event.clockSkewSeconds }
    : {}),
  ...definedOnly({ supersedesEventId: event.supersedesEventId }),
});

/** Whether the date is inside the employment. Unknown when Employment cannot say. */
export const employedOn = async (
  dependencies: AttendanceDependencies,
  state: AttendanceDayState,
): Promise<boolean | undefined> => {
  const employment = await dependencies.employment.find(state.employmentId, state.attendanceDate);

  if (employment === undefined) return undefined;
  if (state.attendanceDate < employment.startDate) return false;
  return employment.endDate === undefined || state.attendanceDate <= employment.endDate;
};

/** Worked minutes on the earlier days of the same week, only where a weekly limit is set. */
export const weekWorkedBefore = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  state: AttendanceDayState,
  resolved: {
    readonly policy: { readonly weeklyLimitMinutes?: number; readonly weekStartsOn: number };
  },
): Promise<number> => {
  if (resolved.policy.weeklyLimitMinutes === undefined) return 0;

  const weekday = new Date(`${state.attendanceDate}T00:00:00Z`).getUTCDay();
  const back = (weekday - resolved.policy.weekStartsOn + 7) % 7;

  if (back === 0) return 0;

  const days = await dependencies.stores.days.forPeriod(
    transaction,
    state.employmentId,
    addDays(state.attendanceDate, -back),
    addDays(state.attendanceDate, -1),
  );

  return days.reduce((total, day) => total + day.workedMinutes, 0);
};

/**
 * The events that count towards the day's arithmetic.
 *
 * Every event on the date is read, then the ones an approved removal took out are dropped. They
 * stay in the table and stay readable; they simply leave the sum, and the correction record says
 * who removed them and why — which is the difference between a corrected record and a deleted one
 * (ADR-0052).
 */
export const countedEvents = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  state: AttendanceDayState,
): Promise<readonly TimeEventState[]> => {
  const stored = await dependencies.stores.events.forDay(
    transaction,
    state.employmentId,
    state.attendanceDate,
  );
  const removed = new Set(
    await dependencies.stores.corrections.appliedRemovals(
      transaction,
      state.employmentId,
      state.attendanceDate,
    ),
  );

  return stored.filter((event) => !removed.has(event.id));
};

/**
 * What Leave could say about the day.
 *
 * `known: false` becomes the `unknown` state, and the calculation turns that into
 * `absence_pending_explanation` rather than `absent_unexplained`. Nothing here invents an answer
 * when Leave cannot give one (ADR-0056).
 */
export const leaveOverlayFor = async (
  dependencies: AttendanceDependencies,
  state: Pick<AttendanceDayState, 'employmentId' | 'attendanceDate'>,
): Promise<LeaveOverlay> => {
  const coverage: LeaveCoverage = await dependencies.leave.approvedLeaveFor(
    state.employmentId,
    state.attendanceDate,
    state.attendanceDate,
  );

  if (!coverage.known) return { state: 'unknown', minutes: 0 };

  const days = coverage.days.filter((entry) => entry.onDate === state.attendanceDate);

  if (days.length === 0) return { state: 'none', minutes: 0 };
  // Full-day leave is the day's expected minutes, which the calculation works out itself. Before the
  // audit this read the *stored* expected minutes, which a day's first calculation does not have
  // yet, so a full day of leave counted as a full day of absence (audit H-1).
  if (days.some((day) => day.coverage === 'full_day')) {
    return { state: 'applied', minutes: 0, fullDay: true };
  }
  // Every part-day leave on the date, with where it sits (two hourly requests are both leave).
  const pieces = days.map((day): LeavePiece => ({
    minutes: day.minutes ?? 0,
    ...(day.half === undefined ? {} : { half: day.half }),
    ...(day.startLocal === undefined ? {} : { startLocal: day.startLocal }),
  }));
  return {
    state: 'applied',
    minutes: pieces.reduce((total, piece) => total + piece.minutes, 0),
    pieces,
  };
};
