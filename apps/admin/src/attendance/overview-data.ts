import type {
  AttendanceDashboardView,
  AttendanceDayView,
  AttendanceExceptionView,
  ExceptionKind,
} from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import { positionOf, type PagePosition } from '../shell/page-numbers';

import { shiftDate } from './overview';

/**
 * What the Attendance Overview reads beyond the day's counts (owner, 10 Dec 2026): one page of
 * "Fix these" at a time, and the people behind a tile when the reader clicks it ("when click on
 * late card will show the late employee list").
 *
 * Every list comes from Attendance's own days and exceptions for the chosen day, by the same rules
 * the counts use, so a tile and its list always agree: at work means clocked in; late is one per
 * day however often a recalculation superseded its exception; not in yet is expected, not clocked
 * in and not already an unexplained absence.
 */

export const TILES = ['expected', 'atWork', 'late', 'absent', 'notYet', 'missed'] as const;
export type TileKey = (typeof TILES)[number];

export const tileOf = (requested: string | undefined): TileKey | undefined =>
  TILES.find((tile) => tile === requested);

export const FIX_PAGE_SIZE = 10;
export const LIST_PAGE_SIZE = 10;

/** How far back missed punches are counted: the dashboard's own two weeks before the day. */
const MISSED_LOOKBACK_DAYS = 14;

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

export interface FixPage {
  readonly items: readonly AttendanceExceptionView[];
  readonly position: PagePosition;
}

/** One page of the open exceptions, as the server pages them. */
export const loadFixPage = async (page: number): Promise<FixPage | undefined> => {
  const found = await apiRead<Paged<AttendanceExceptionView>>(
    `/attendance/exceptions?state=open&page=${String(page)}&size=${String(FIX_PAGE_SIZE)}`,
  );
  if (found === undefined) return undefined;
  return { items: found.items, position: positionOf(page, FIX_PAGE_SIZE, found.total) };
};

/** One person on a tile's list, and what the line beside their name says. */
export interface ListedPerson {
  readonly key: string;
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly zone?: string;
  /** Clocked in at, for "At work"; due in at, for "Expected" and "Not in yet". */
  readonly at?: Date;
  readonly minutes?: number;
  readonly kind?: ExceptionKind;
}

const BIG = 'page=1&size=100';

const days = (date: string): Promise<Paged<AttendanceDayView> | undefined> =>
  apiRead<Paged<AttendanceDayView>>(`/attendance/days?fromDate=${date}&toDate=${date}&${BIG}`);

const exceptions = (
  kind: ExceptionKind,
  from: string,
  to: string,
  open: boolean,
): Promise<Paged<AttendanceExceptionView> | undefined> =>
  apiRead<Paged<AttendanceExceptionView>>(
    `/attendance/exceptions?kind=${kind}${open ? '&state=open' : ''}&fromDate=${from}&toDate=${to}&${BIG}`,
  );

const dayPerson = (day: AttendanceDayView, at: Date | undefined): ListedPerson => ({
  key: day.attendanceDayId,
  employmentId: day.employmentId,
  attendanceDate: day.attendanceDate,
  zone: day.zone,
  ...(at === undefined ? {} : { at }),
});

const exceptionPerson = (exception: AttendanceExceptionView): ListedPerson => ({
  key: exception.exceptionId,
  employmentId: exception.employmentId,
  attendanceDate: exception.attendanceDate,
  kind: exception.kind,
  ...(exception.minutes === undefined ? {} : { minutes: exception.minutes }),
});

/** Late is one line per day: a recalculation's superseded exceptions are history. */
export const lateOnce = (
  found: readonly AttendanceExceptionView[],
): readonly AttendanceExceptionView[] => {
  const seen = new Set<string>();
  return found.filter((exception) => {
    if (exception.state === 'superseded' || seen.has(exception.attendanceDayId)) return false;
    seen.add(exception.attendanceDayId);
    return true;
  });
};

const expectedDays = (found: readonly AttendanceDayView[]): readonly AttendanceDayView[] =>
  found.filter((day) => day.expectedMinutes > 0);

/**
 * The people the shifts and rotas expect who have no day yet (owner test 20 Dec 2026): not in yet
 * today, absent on a past day nobody opened. The same list the dashboard counted.
 */
const plannedPeople = async (date: string): Promise<readonly ListedPerson[]> => {
  const dashboard = await apiRead<AttendanceDashboardView>(
    `/attendance/dashboard?onDate=${date}&planned=true`,
  );
  return (dashboard?.withoutDay ?? []).map((employmentId) => ({
    key: `planned-${employmentId}`,
    employmentId,
    attendanceDate: date,
  }));
};

/** Both absence kinds: a no-show day opened by the housekeeping is "absent_unexplained". */
const absences = async (date: string): Promise<readonly AttendanceExceptionView[] | undefined> => {
  const [pending, unexplained] = await Promise.all([
    exceptions('absence_pending_explanation', date, date, true),
    exceptions('absent_unexplained', date, date, true),
  ]);
  if (pending === undefined && unexplained === undefined) return undefined;
  return [...(pending?.items ?? []), ...(unexplained?.items ?? [])];
};

const notYetIn = async (
  date: string,
  today: string,
): Promise<readonly ListedPerson[] | undefined> => {
  const [all, absent, planned] = await Promise.all([
    days(date),
    absences(date),
    date >= today ? plannedPeople(date) : Promise.resolve([]),
  ]);
  if (all === undefined) return undefined;
  const away = new Set((absent ?? []).map((exception) => exception.attendanceDayId));
  return [
    ...expectedDays(all.items)
      .filter((day) => day.firstInAt === undefined && !away.has(day.attendanceDayId))
      .map((day) => dayPerson(day, day.expectedStartAt)),
    ...planned,
  ];
};

const missed = async (date: string): Promise<readonly ListedPerson[] | undefined> => {
  const from = shiftDate(date, -MISSED_LOOKBACK_DAYS);
  const to = shiftDate(date, -1);
  const [ins, outs] = await Promise.all([
    exceptions('missing_clock_in', from, to, true),
    exceptions('missing_clock_out', from, to, true),
  ]);
  if (ins === undefined && outs === undefined) return undefined;
  return [...(ins?.items ?? []), ...(outs?.items ?? [])]
    .sort((left, right) => right.attendanceDate.localeCompare(left.attendanceDate))
    .map(exceptionPerson);
};

const expectedOn = async (date: string): Promise<readonly ListedPerson[] | undefined> => {
  const [found, planned] = await Promise.all([days(date), plannedPeople(date)]);
  return found === undefined
    ? undefined
    : [
        ...found.items
          .filter((day) => day.expectedMinutes > 0)
          .map((day) => dayPerson(day, day.expectedStartAt)),
        ...planned,
      ];
};

const absentOn = async (
  date: string,
  today: string,
): Promise<readonly ListedPerson[] | undefined> => {
  const [found, planned] = await Promise.all([
    absences(date),
    date < today ? plannedPeople(date) : Promise.resolve([]),
  ]);
  return found === undefined ? undefined : [...found.map(exceptionPerson), ...planned];
};

/** The people behind one tile on one day, or undefined when Attendance did not answer. */
export const loadTileList = async (
  tile: TileKey,
  date: string,
  today: string,
): Promise<readonly ListedPerson[] | undefined> => {
  switch (tile) {
    case 'expected':
      return expectedOn(date);
    case 'atWork':
      return (await days(date))?.items
        .filter((day) => day.firstInAt !== undefined || day.workedMinutes > 0)
        .map((day) => dayPerson(day, day.firstInAt));
    case 'late': {
      const found = await exceptions('late_arrival', date, date, false);
      return found === undefined ? undefined : lateOnce(found.items).map(exceptionPerson);
    }
    case 'absent':
      return absentOn(date, today);
    case 'notYet':
      return notYetIn(date, today);
    default:
      return missed(date);
  }
};
