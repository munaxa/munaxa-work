import {
  MINUTES_PER_DAY,
  addDays,
  crossesMidnight,
  minutesOfDay,
} from './attendance-vocabulary.js';
import type { SegmentState, ShiftState } from './shift.js';

/** Minutes a wall-clock pair spans, through midnight when the end is not after the start. */
export const spanMinutes = (startLocal: string, endLocal: string): number => {
  const start = minutesOfDay(startLocal);
  const end = minutesOfDay(endLocal);

  return end > start ? end - start : MINUTES_PER_DAY - start + end;
};

/**
 * What the day asks of the person, in minutes (audit F2, 9 Dec 2026).
 *
 * An authored figure wins. Where the shift kept the default — its span — the span is not what was
 * asked: an unpaid break is not working time (Jordan Labour Law Art. 56: "the time allocated for
 * meals and breaks shall not be counted"), and the gap in a split shift is not part of the shift at
 * all. So the default becomes the work segments' own minutes, less the unpaid breaks. Worked out
 * here rather than stored at publishing, so shifts published before the fix are read the same way.
 */
export const expectedMinutesOf = (shift: ShiftState, segments: readonly SegmentState[]): number => {
  const span = spanMinutes(shift.startLocal, shift.endLocal);

  if (shift.expectedMinutes !== span) return shift.expectedMinutes;

  const work = segments.filter((segment) => segment.kind === 'work');
  const worked =
    work.length === 0
      ? span
      : Math.min(
          span,
          work.reduce((total, one) => total + spanMinutes(one.startLocal, one.endLocal), 0),
        );
  const unpaid = segments
    .filter((segment) => segment.kind === 'break' && !segment.paid)
    .reduce((total, one) => total + spanMinutes(one.startLocal, one.endLocal), 0);

  return Math.max(0, worked - unpaid);
};

/**
 * Which civil date a wall-clock time inside a shift falls on, given the date the shift starts.
 *
 * A time earlier than the shift's start belongs to the next morning of an overnight shift; on a
 * shift that does not cross midnight every time is on the start date.
 */
export const dateWithinShift = (
  shift: Pick<ShiftState, 'startLocal' | 'endLocal'>,
  shiftDate: string,
  wallClock: string,
): string =>
  crossesMidnight(shift.startLocal, shift.endLocal) &&
  minutesOfDay(wallClock) < minutesOfDay(shift.startLocal)
    ? addDays(shiftDate, 1)
    : shiftDate;
