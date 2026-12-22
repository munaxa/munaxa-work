import type { OwnDay, OwnPunch } from './views';

/**
 * Today's activity and the honest name of each day (redesign, 10 Dec 2026).
 *
 * The owner's mockup marked a day "Absent" although it had a clock-in. A day is only absent when
 * nobody clocked in; a clock-in without a clock-out is "at work" today and "no clock-out" on a
 * day that is over, so the employee is told what is missing rather than that they were not there.
 */

export interface TodayActivity {
  readonly firstIn?: OwnPunch;
  readonly breakStart?: OwnPunch;
  readonly breakEnd?: OwnPunch;
  readonly lastOut?: OwnPunch;
  /** In, on a break, out, or not yet in. */
  readonly state: 'in' | 'break' | 'out' | 'none';
  /**
   * Minutes worked today, breaks left out: only a start with its stop counts (owner, 15 Dec 2026),
   * so a stretch still open adds nothing until it is closed.
   */
  readonly workedMinutes: number;
  readonly punches: readonly OwnPunch[];
}

const at = (punch: OwnPunch): number => new Date(punch.occurredAt).getTime();

export const todayActivity = (punches: readonly OwnPunch[], today: string): TodayActivity => {
  const mine = punches
    .filter((punch) => punch.attendanceDate === today && !Number.isNaN(at(punch)))
    .sort((a, b) => at(a) - at(b));
  const workedMs = firstToLastMs(mine);

  const last = mine.at(-1);
  const state =
    last === undefined
      ? 'none'
      : last.kind === 'break_start'
        ? 'break'
        : last.kind === 'clock_out'
          ? 'out'
          : 'in';
  const find = (kind: string, from: 'first' | 'last'): OwnPunch | undefined =>
    from === 'first'
      ? mine.find((punch) => punch.kind === kind)
      : mine.filter((punch) => punch.kind === kind).at(-1);

  return {
    ...optional('firstIn', find('clock_in', 'first')),
    ...optional('breakStart', find('break_start', 'last')),
    ...optional('breakEnd', find('break_end', 'last')),
    ...optional('lastOut', find('clock_out', 'last')),
    state,
    workedMinutes: Math.floor(workedMs / 60_000),
    punches: mine,
  };
};

/**
 * First in, last out (owner, 22 Dec 2026), as the server counts the day: from the first clock-in or
 * clock-out to the last clock-in or clock-out, less the breaks closed between them. A single punch
 * counts nothing yet.
 */
const firstToLastMs = (mine: readonly OwnPunch[]): number => {
  const clock = mine.filter((punch) => punch.kind === 'clock_in' || punch.kind === 'clock_out');
  const first = clock.at(0);
  const latest = clock.at(-1);

  if (first === undefined || latest === undefined || at(latest) <= at(first)) return 0;

  let breaksMs = 0;
  let breakFrom: number | undefined;

  for (const punch of mine) {
    if (at(punch) < at(first) || at(punch) > at(latest)) continue;
    if (punch.kind === 'break_start') breakFrom = at(punch);
    else if (punch.kind === 'break_end' && breakFrom !== undefined) {
      breaksMs += Math.max(0, at(punch) - breakFrom);
      breakFrom = undefined;
    }
  }
  return Math.max(0, at(latest) - at(first) - breaksMs);
};

const optional = <TKey extends string>(
  key: TKey,
  punch: OwnPunch | undefined,
): Partial<Record<TKey, OwnPunch>> =>
  punch === undefined ? {} : ({ [key]: punch } as Record<TKey, OwnPunch>);

export type DayStatusKey =
  | 'dayOff'
  | 'holiday'
  | 'leave'
  | 'atWork'
  | 'missingPunch'
  | 'absent'
  | 'short'
  | 'worked'
  | 'noRecord'
  | 'upcoming';

export type DayTone = 'success' | 'warning' | 'danger' | 'muted' | 'info';

const TONE: Readonly<Record<DayStatusKey, DayTone>> = {
  dayOff: 'muted',
  holiday: 'muted',
  leave: 'info',
  upcoming: 'muted',
  atWork: 'info',
  missingPunch: 'warning',
  noRecord: 'muted',
  absent: 'danger',
  short: 'warning',
  worked: 'success',
};

/** A day that is not a day of work to judge: off, a holiday, on leave, still to come, or today. */
const notJudged = (
  day: OwnDay,
  today: string,
  missed: ReadonlySet<string>,
): DayStatusKey | undefined => {
  if (day.dayKind === 'rest') return 'dayOff';
  if (day.dayKind === 'holiday') return 'holiday';
  if (day.leaveMinutes > 0 && day.workedMinutes === 0) return 'leave';
  return day.attendanceDate > today ? 'upcoming' : openDay(day, today, missed);
};

/**
 * A past day with a punch missing (owner, 16 Dec 2026: "also missing punch"), the same rule as the
 * app: one of the clock-in and clock-out absent, a clock-out not after the clock-in, or a missed
 * punch HR has not fixed yet. A day with no punch at all is judged as absent instead.
 */
const missingPunch = (day: OwnDay, missed: ReadonlySet<string>): boolean => {
  const hasIn = day.firstInAt !== undefined;
  const hasOut = day.lastOutAt !== undefined;

  if (missed.has(day.attendanceDate) || hasIn !== hasOut) return true;
  return hasIn && hasOut && Date.parse(day.lastOutAt ?? '') <= Date.parse(day.firstInAt ?? '');
};

/** Today at work or not yet in, or a past day with a punch missing. */
const openDay = (
  day: OwnDay,
  today: string,
  missed: ReadonlySet<string>,
): DayStatusKey | undefined => {
  if (day.attendanceDate === today) {
    if (day.firstInAt === undefined) return 'noRecord';
    return day.lastOutAt === undefined ? 'atWork' : undefined;
  }
  return missingPunch(day, missed) ? 'missingPunch' : undefined;
};

/** A past day of work, by the time worked and missed. */
const judged = (day: OwnDay): DayStatusKey => {
  if (day.absenceMinutes > 0) return day.workedMinutes === 0 ? 'absent' : 'short';
  return day.workedMinutes > 0 ? 'worked' : 'noRecord';
};

/** What a day was for the reader, in words and colour, never "absent" when they clocked in. */
export const dayStatusOf = (
  day: OwnDay,
  today: string,
  missed: ReadonlySet<string> = new Set(),
): { readonly key: DayStatusKey; readonly tone: DayTone } => {
  const key = notJudged(day, today, missed) ?? judged(day);

  return { key, tone: TONE[key] };
};

/** The month's figures for the tiles: days worked, time worked, days absent, short days. */
export const monthFigures = (
  days: readonly OwnDay[],
  today: string,
): {
  readonly workedDays: number;
  readonly workedMinutes: number;
  readonly absentDays: number;
  readonly shortDays: number;
  readonly workingDays: number;
} => {
  const statuses = days.map((day) => ({ day, status: dayStatusOf(day, today).key }));

  return {
    workedDays: statuses.filter(({ status }) => status === 'worked' || status === 'short').length,
    workedMinutes: days.reduce((sum, day) => sum + day.workedMinutes, 0),
    absentDays: statuses.filter(({ status }) => status === 'absent').length,
    shortDays: statuses.filter(({ status }) => status === 'short').length,
    workingDays: days.filter((day) => day.dayKind === 'working' && day.attendanceDate <= today)
      .length,
  };
};
