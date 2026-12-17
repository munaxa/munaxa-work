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
 * all. So the default becomes the minutes inside the work segments that no unpaid break covers.
 * Worked out here rather than stored at publishing, so shifts published before the fix are read the
 * same way.
 *
 * Only the part of an unpaid break that falls inside work is taken off. A shift drawn as 08:00-13:00
 * and 14:00-17:00 of work with a 13:00-14:00 break (how the admin's New shift lays it out) already
 * leaves the break out of its work segments: taking it off again gave 7 hours, not 8, and an hour
 * of overtime every day (owner's full-month test, 17 Dec 2026).
 */
export const expectedMinutesOf = (shift: ShiftState, segments: readonly SegmentState[]): number => {
  const span = spanMinutes(shift.startLocal, shift.endLocal);

  if (shift.expectedMinutes !== span) return shift.expectedMinutes;

  const work = segments.filter((segment) => segment.kind === 'work');
  const unpaid = segments.filter((segment) => segment.kind === 'break' && !segment.paid);
  // One flag per minute of the shift, counted from its start (at most a day, so this is cheap and
  // needs no care over segments that touch, overlap or run through midnight).
  const working = new Array<boolean>(span).fill(work.length === 0);
  const mark = (segment: SegmentState, value: boolean): void => {
    const from = offsetInShift(shift, segment.startLocal);
    const length = spanMinutes(segment.startLocal, segment.endLocal);
    for (let minute = from; minute < Math.min(span, from + length); minute += 1) {
      working[minute] = value;
    }
  };

  for (const segment of work) mark(segment, true);
  for (const segment of unpaid) mark(segment, false);

  return working.filter(Boolean).length;
};

/** Minutes from the shift's start to a wall-clock time inside it, through midnight. */
const offsetInShift = (shift: Pick<ShiftState, 'startLocal'>, wallClock: string): number =>
  (minutesOfDay(wallClock) - minutesOfDay(shift.startLocal) + MINUTES_PER_DAY) % MINUTES_PER_DAY;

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
