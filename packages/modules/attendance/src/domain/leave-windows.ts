import type { Interval, Pairing } from './pairing.js';
import type { Bounds, LeavePiece, Window } from './calculation-types.js';
import { instantAt } from './zoned-time.js';

/**
 * Approved part-day leave, taken off a first-in, last-out day (owner, 22 Dec 2026).
 *
 * A day runs from its first punch to its last, so the time away in between counts as worked unless
 * the person asked for leave for it. Leave that Leave can place on the clock (hourly leave from its
 * start time, a half day from the shift's start or end) is cut out of the worked interval, so a
 * leave taken before the first punch or after the last one is never taken off twice. Leave that
 * cannot be placed (no start time, no shift) is assumed to fall inside the day.
 */
export interface OnSite {
  /** The worked intervals with placed leave cut out. */
  readonly pairing: Pairing;
  /** Minutes of leave that could not be placed, to take off the worked total. */
  readonly unplacedMinutes: number;
}

export const withoutLeave = (
  pairing: Pairing,
  pieces: readonly LeavePiece[] | undefined,
  placing: { readonly attendanceDate: string; readonly zone: string; readonly bounds: Bounds },
): OnSite => {
  if (pieces === undefined || pieces.length === 0) return { pairing, unplacedMinutes: 0 };

  const placed: Window[] = [];
  let unplacedMinutes = 0;

  for (const piece of pieces) {
    const window = windowOf(piece, placing);

    if (window === undefined) unplacedMinutes += Math.max(0, piece.minutes);
    else placed.push(window);
  }
  const work = placed.reduce<readonly Interval[]>(
    (intervals, window) => intervals.flatMap((interval) => cut(interval, window)),
    pairing.work,
  );

  return { pairing: { ...pairing, work }, unplacedMinutes };
};

const MINUTE = 60_000;

const windowOf = (
  piece: LeavePiece,
  placing: { readonly attendanceDate: string; readonly zone: string; readonly bounds: Bounds },
): Window | undefined => {
  const length = Math.max(0, piece.minutes) * MINUTE;
  const { expectedStartAt, expectedEndAt } = placing.bounds.instants;

  if (piece.startLocal !== undefined) {
    const from = instantAt(placing.attendanceDate, piece.startLocal, placing.zone);
    return { from, to: new Date(from.getTime() + length) };
  }
  if (piece.half === 'first' && expectedStartAt !== undefined) {
    return { from: expectedStartAt, to: new Date(expectedStartAt.getTime() + length) };
  }
  if (piece.half === 'second' && expectedEndAt !== undefined) {
    return { from: new Date(expectedEndAt.getTime() - length), to: expectedEndAt };
  }
  return undefined;
};

/** The parts of a worked interval outside a leave window: none, one or two. */
const cut = (interval: Interval, window: Window): readonly Interval[] => {
  const from = interval.from.getTime();
  const to = interval.to.getTime();
  const leaveFrom = window.from.getTime();
  const leaveTo = window.to.getTime();

  if (leaveTo <= from || leaveFrom >= to) return [interval];

  const parts: Interval[] = [];

  if (leaveFrom > from) parts.push(part(interval, from, leaveFrom));
  if (leaveTo < to) parts.push(part(interval, leaveTo, to));
  return parts;
};

const part = (interval: Interval, from: number, to: number): Interval => ({
  ...interval,
  from: new Date(from),
  to: new Date(to),
  minutes: Math.round((to - from) / MINUTE),
});
