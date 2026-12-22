import { isOpeningEvent, type EventKind } from './attendance-vocabulary.js';
import { minutesBetween } from './zoned-time.js';

/**
 * Turning a list of punches into intervals.
 *
 * The one rule worth stating before the code: **nothing is invented to close a pair.** A day whose
 * clock-out never arrived is reported as incomplete, not completed at the shift's end time. A
 * system that guesses an end time is a system that pays a guess, and the guess is always in
 * somebody's favour.
 *
 * Ordering is by `occurredAt` and never by arrival, because an offline mobile queue delivers a
 * morning punch after an afternoon one as a matter of course. Pairing is recomputed from scratch on
 * every calculation, so a late arrival simply produces a different — and better — answer.
 */

export interface PairableEvent {
  readonly id: string;
  readonly kind: EventKind;
  readonly occurredAt: Date;
  readonly supersedesEventId?: string;
  /** When the server accepted it. Read to tell a punch that arrived after a sign-off (audit). */
  readonly receivedAt?: Date;
  readonly source?: string;
  /** True when the client's time was disbelieved and the server's receipt used instead. */
  readonly timedByServer?: boolean;
  /**
   * Set when the person's own device said "offline" and its time was believed beyond the tolerance:
   * how far it was from the server's receipt, in seconds (security review H-1).
   */
  readonly selfReportedSkewSeconds?: number;
}

export interface Interval {
  readonly kind: 'work' | 'break';
  readonly from: Date;
  readonly to: Date;
  readonly minutes: number;
  readonly fromEventId: string;
  readonly toEventId: string;
}

export interface Pairing {
  readonly work: readonly Interval[];
  readonly breaks: readonly Interval[];
  /** Openers with no closer, and closers with no opener. Each becomes a `missing_*` exception. */
  readonly unmatched: readonly PairableEvent[];
  /** Events that could not be placed at all — a break outside any shift, for instance. */
  readonly invalid: readonly PairableEvent[];
  /** Breaks started and never ended. Their own exception, not a missing clock-out (audit M-1). */
  readonly openBreaks: readonly PairableEvent[];
  /**
   * A second punch of the same kind inside the policy's duplicate window: a double press or a
   * second reader. Kept in the table and named for a human; left out of the arithmetic (audit F5).
   */
  readonly duplicates: readonly PairableEvent[];
  /** Worked intervals longer than any real one can be. Not counted, and the day is blocked (C-1). */
  readonly tooLong: readonly Interval[];
  readonly firstIn?: Date;
  readonly lastOut?: Date;
}

/**
 * Removes what a correction replaced, then orders what is left.
 *
 * A superseded event is still in the database and still readable — that is the whole point of
 * ADR-0052 — but it is not part of the day's arithmetic. Filtering here rather than in the query
 * keeps the rule in the domain, where a reader can find it.
 */
export const live = (events: readonly PairableEvent[]): readonly PairableEvent[] => {
  const superseded = new Set(
    events.map((event) => event.supersedesEventId).filter((id): id is string => id !== undefined),
  );

  return [...events]
    .filter((event) => !superseded.has(event.id))
    .sort((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime());
};

/**
 * Pairs a day's events into worked and break intervals.
 *
 * Breaks nest inside an open work interval: a `break_start` with no clock-in before it is not a
 * break somebody took, it is a punch that makes no sense, and calling it one would silently deduct
 * time from a day nobody worked.
 */
export interface PairingRules {
  /** Same-kind punches this close together are one punch twice. 0 turns the check off. */
  readonly duplicateWindowSeconds?: number;
  /** A worked interval longer than this is not counted. Absent: no limit. */
  readonly maxIntervalMinutes?: number;
}

export const pair = (events: readonly PairableEvent[], rules: PairingRules = {}): Pairing => {
  const ordered = live(events);
  const duplicates =
    rules.duplicateWindowSeconds === undefined || rules.duplicateWindowSeconds <= 0
      ? []
      : nearDuplicates(ordered, rules.duplicateWindowSeconds);
  const repeated = new Set(duplicates.map((event) => event.id));
  const counted = ordered.filter((event) => !repeated.has(event.id));
  const result: Accumulated = { work: [], breaks: [], unmatched: [], invalid: [], openBreaks: [] };
  let open: OpenPunches = {};

  for (const event of counted) {
    open = absorb(event, open, result);
  }
  if (open.break !== undefined) result.openBreaks.push(open.break);

  // First in, last out (owner, 22 Dec 2026): the day runs from its first punch to its last,
  // whichever button each was. Time away in between is covered by a leave request, not by the
  // punches. Only a day with a single punch has no end, and nothing is invented to close it.
  const presence = counted.filter((event) => isWorkPunch(event.kind));
  const span = spanOf(presence);
  const unmatched = span === undefined ? presence : unclosedEnds(presence);
  const all = span === undefined ? [] : [span];

  const limit = rules.maxIntervalMinutes;
  const tooLong = limit === undefined ? [] : all.filter((interval) => interval.minutes > limit);
  const work = tooLong.length === 0 ? all : [];

  return { ...result, work, unmatched, duplicates, tooLong, ...boundsOf(presence, span) };
};

const isWorkPunch = (kind: EventKind): boolean => kind === 'clock_in' || kind === 'clock_out';

/** The day's one worked interval: first punch to last, when there are at least two. */
const spanOf = (presence: readonly PairableEvent[]): Interval | undefined => {
  const first = presence[0];
  const last = presence[presence.length - 1];

  if (first === undefined || last === undefined || first === last) return undefined;
  return intervalOf('work', first, last);
};

/**
 * The ends of a day that plainly never closed (security review H-1, 22 Dec 2026).
 *
 * Two clock-ins, or two clock-outs, still count first to last: one button was pressed for both. But
 * a day that ends on a clock-in after the person had already clocked out (in, out, in) is a day
 * whose last clock-out was forgotten, and a day that starts on a clock-out with a clock-in after it
 * (out, in, out) is missing its first clock-in. Those stay blocked for a human, as before.
 */
const unclosedEnds = (presence: readonly PairableEvent[]): readonly PairableEvent[] => {
  const first = presence[0];
  const last = presence[presence.length - 1];
  const found: PairableEvent[] = [];

  if (first === undefined || last === undefined) return found;
  if (first.kind === 'clock_out' && presence.some((event) => event.kind === 'clock_in')) {
    found.push(first);
  }
  if (last.kind === 'clock_in' && presence.some((event) => event.kind === 'clock_out')) {
    found.push(last);
  }
  return found;
};

/** What is still open as the day is walked. Replaced rather than mutated, one punch at a time. */
interface OpenPunches {
  readonly work?: PairableEvent;
  readonly break?: PairableEvent;
}

interface Accumulated {
  readonly work: Interval[];
  readonly breaks: Interval[];
  readonly unmatched: PairableEvent[];
  readonly invalid: PairableEvent[];
  readonly openBreaks: PairableEvent[];
}

/**
 * One punch, against what is currently open.
 *
 * Split from the walk so each half stays inside its complexity budget, and along a seam that is the
 * rule rather than an arbitrary cut: **a break nests inside an open work interval**. A
 * `break_start` with no clock-in before it is not a break somebody took, it is a punch that makes
 * no sense — and calling it one would silently deduct time from a day nobody worked.
 */
const absorb = (event: PairableEvent, open: OpenPunches, result: Accumulated): OpenPunches =>
  event.kind === 'clock_in' || event.kind === 'clock_out'
    ? absorbWork(event, open, result)
    : absorbBreak(event, open, result);

const absorbWork = (event: PairableEvent, open: OpenPunches, result: Accumulated): OpenPunches => {
  // A break left open by a clock-in or a clock-out is an unmatched punch either way: nobody
  // recorded coming back, and closing it at the departure would credit the break as worked time.
  if (open.break !== undefined) result.openBreaks.push(open.break);
  // First in, last out: whichever button was pressed, the person has been here since their first
  // punch, so a break may follow any of them. The worked interval itself is the span (see `pair`).
  return { work: open.work ?? event };
};

const absorbBreak = (event: PairableEvent, open: OpenPunches, result: Accumulated): OpenPunches => {
  if (event.kind === 'break_start') {
    if (open.work === undefined) {
      result.invalid.push(event);
      return open;
    }
    if (open.break !== undefined) result.openBreaks.push(open.break);
    return { work: open.work, break: event };
  }
  if (open.break === undefined) {
    result.invalid.push(event);
    return open;
  }
  result.breaks.push(intervalOf('break', open.break, event));
  return { ...(open.work === undefined ? {} : { work: open.work }) };
};

const intervalOf = (kind: 'work' | 'break', from: PairableEvent, to: PairableEvent): Interval => ({
  kind,
  from: from.occurredAt,
  to: to.occurredAt,
  minutes: Math.max(0, minutesBetween(from.occurredAt, to.occurredAt)),
  fromEventId: from.id,
  toEventId: to.id,
});

/**
 * The first arrival and the last departure of the day.
 *
 * Taken from the events rather than from the paired intervals, so a day with a missing clock-out
 * still reports when the person arrived. A screen that showed nothing because the pair was
 * incomplete would hide the very fact somebody needs in order to correct it.
 */
const boundsOf = (
  presence: readonly PairableEvent[],
  span: Interval | undefined,
): { readonly firstIn?: Date; readonly lastOut?: Date } => {
  if (span !== undefined) return { firstIn: span.from, lastOut: span.to };

  const single = presence[0];

  if (single === undefined) return {};
  return single.kind === 'clock_in'
    ? { firstIn: single.occurredAt }
    : { lastOut: single.occurredAt };
};

/** Whether an unmatched event is an opener, which decides which `missing_*` exception it becomes. */
export const isMissingCloser = (event: PairableEvent): boolean => isOpeningEvent(event.kind);

/**
 * Punches of the same kind close enough together to be one event arriving twice.
 *
 * Deliberately *not* the same test as deduplication. The `event_key` index catches a device
 * resending the identical punch; this catches two readers, or a person pressing twice, producing
 * two genuinely distinct rows seconds apart. Both are recorded — deleting one would be Attendance
 * deciding which reader to believe — and a human is asked.
 */
export const nearDuplicates = (
  events: readonly PairableEvent[],
  windowSeconds: number,
): readonly PairableEvent[] => {
  const ordered = live(events);
  const found: PairableEvent[] = [];

  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];

    if (previous === undefined || current === undefined) continue;
    if (previous.kind !== current.kind) continue;

    const apart = (current.occurredAt.getTime() - previous.occurredAt.getTime()) / 1000;

    if (apart <= windowSeconds) found.push(current);
  }
  return found;
};
