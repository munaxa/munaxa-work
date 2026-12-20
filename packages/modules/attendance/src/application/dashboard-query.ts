import { success, type Query, type QueryHandler, type Transaction } from '@work/kernel';

import { civilDateAt } from '../domain/zoned-time.js';
import type { AttendanceDayState, DayExceptionState } from '../domain/attendance-day-state.js';
import type { AttendanceDashboardView } from '../contracts/views.js';

import { DEFAULT_ZONE, tenantZone } from './expectation-resolution.js';
import { PLANNED_LIMIT, plannedWithoutDay } from './planned-days.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';

/** The Attendance overview's counts for one day (apart from `attendance-queries.ts` for size). */

const MAX_PAGE_SIZE = 100;

export interface ReadDashboard extends Query {
  readonly queryName: 'attendance.dashboard';
  readonly onDate?: string;
  /**
   * Count also the people the shifts and rotas expect who have no day yet (owner test 20 Dec 2026:
   * "the overview does not show real info"). A day exists only once somebody punched, or once the
   * housekeeping opened it the day after, so without this today's "expected" was only the people
   * already in. It reads each active employment's plan, so only the Attendance page asks for it.
   */
  readonly planned?: boolean;
}

/** Every day of one date, page by page (a company has more people than one page holds). */
const allDaysOn = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  onDate: string,
): Promise<AttendanceDayState[]> => {
  const all: AttendanceDayState[] = [];
  for (let offset = 0; offset < PLANNED_LIMIT * 2; offset += MAX_PAGE_SIZE) {
    const page = await dependencies.stores.days.search(transaction, {
      limit: MAX_PAGE_SIZE,
      offset,
      fromDate: onDate,
      toDate: onDate,
    });
    all.push(...page.items);
    if (page.items.length < MAX_PAGE_SIZE || all.length >= page.total) break;
  }
  return all;
};

/** The people the plan expects on the date who have no attendance day for it. */

/**
 * Missed punches of the last two weeks before the day, still open (owner, 9 Dec 2026: HR sees the
 * count on the admin home). A punch is fixed by HR, which closes the exception.
 */
const openMissedPunches = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  onDate: string,
): Promise<number> => {
  const pages = await Promise.all(
    (['missing_clock_in', 'missing_clock_out'] as const).map((kind) =>
      dependencies.stores.exceptions.search(transaction, {
        limit: 1,
        offset: 0,
        kind,
        state: 'open',
        fromDate: shiftCivilDate(onDate, -MISSED_PUNCH_LOOKBACK_DAYS),
        toDate: shiftCivilDate(onDate, -1),
      }),
    ),
  );
  return pages.reduce((sum, page) => sum + page.total, 0);
};

/**
 * Who was expected, who came in and who came in late on one day (owner test, 10 Dec 2026: the
 * overview showed "Late 4" for one person expected and "At work 0" for somebody who had clocked
 * in).
 *
 * A person is at work once they have clocked in, not only once a whole worked span is counted: a
 * day still open has no worked minutes yet. Lateness is counted per day, not per exception, and a
 * recalculation's superseded exceptions are history rather than more late people.
 */
export const dayCounts = (
  days: readonly Pick<AttendanceDayState, 'expectedMinutes' | 'firstInAt' | 'workedMinutes'>[],
  late: readonly Pick<DayExceptionState, 'attendanceDayId' | 'state'>[],
): { readonly expected: number; readonly present: number; readonly late: number } => ({
  expected: days.filter((day) => day.expectedMinutes > 0).length,
  present: days.filter((day) => day.firstInAt !== undefined || day.workedMinutes > 0).length,
  late: new Set(
    late
      .filter((exception) => exception.state !== 'superseded')
      .map((exception) => exception.attendanceDayId),
  ).size,
});

/**
 * People planned to work on the day who have no attendance day yet. Today they are not in yet; on a
 * past day nobody opened, they did not come.
 */
const plannedPart = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  onDate: string,
  days: readonly { readonly employmentId: string }[],
  expected: number,
): Promise<{
  readonly pastAbsent: number;
  readonly view?: {
    readonly expected: number;
    readonly expectedWithoutDay: number;
    readonly withoutDay: Awaited<ReturnType<typeof plannedWithoutDay>>;
  };
}> => {
  const withoutDay = await plannedWithoutDay(
    transaction,
    dependencies,
    onDate,
    new Set(days.map((day) => day.employmentId)),
  );
  const now = dependencies.clock.now();
  const today = civilDateAt(now, await tenantZone(dependencies, civilDateAt(now, DEFAULT_ZONE)));
  return {
    pastAbsent: onDate < today ? withoutDay.length : 0,
    view: {
      expected: expected + withoutDay.length,
      expectedWithoutDay: withoutDay.length,
      withoutDay,
    },
  };
};

/**
 * The counts one screen shows.
 *
 * `awaitingRecalculation` is on the dashboard rather than hidden in an operations view, and that is
 * deliberate: it is the number that reveals a *failure* — days whose inputs moved and which nobody
 * has recalculated — and a number a human sees is a number a human notices growing.
 */
export const readDashboardHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<ReadDashboard, AttendanceDashboardView> => ({
  queryName: 'attendance.dashboard',
  permission: AttendancePermissions.read,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const now = dependencies.clock.now();
      const onDate =
        query.onDate ??
        civilDateAt(now, await tenantZone(dependencies, civilDateAt(now, DEFAULT_ZONE)));
      const days = await allDaysOn(transaction, dependencies, onDate);
      const exceptions = await dependencies.stores.exceptions.search(transaction, {
        limit: 1,
        offset: 0,
        state: 'open',
        fromDate: onDate,
        toDate: onDate,
      });
      const stale = await dependencies.stores.days.stale(transaction, MAX_PAGE_SIZE);
      const pending = await dependencies.stores.exceptions.search(transaction, {
        limit: 1,
        offset: 0,
        // Both absence kinds: a no-show day the housekeeping opened is "absent_unexplained".
        kind: 'absence_pending_explanation,absent_unexplained',
        state: 'open',
        fromDate: onDate,
        toDate: onDate,
      });
      const late = await dependencies.stores.exceptions.search(transaction, {
        limit: MAX_PAGE_SIZE,
        offset: 0,
        kind: 'late_arrival',
        fromDate: onDate,
        toDate: onDate,
      });

      const missed = await openMissedPunches(transaction, dependencies, onDate);
      const counts = dayCounts(days, late.items);
      const planned =
        query.planned === true
          ? await plannedPart(transaction, dependencies, onDate, days, counts.expected)
          : { pastAbsent: 0 };

      return success({
        onDate,
        missedPunches: missed,
        ...counts,
        ...planned.view,
        absencePendingExplanation: pending.total + planned.pastAbsent,
        openExceptions: exceptions.total,
        awaitingRecalculation: stale.length,
      });
    }),
});

/** How far back the admin home counts missed punches: the same two weeks the employee is shown. */
const MISSED_PUNCH_LOOKBACK_DAYS = 14;

const shiftCivilDate = (civilDate: string, days: number): string =>
  new Date(Date.parse(`${civilDate}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
