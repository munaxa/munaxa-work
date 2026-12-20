import {
  pagedResult,
  success,
  type PagedResult,
  type Query,
  type QueryHandler,
  type Transaction,
} from '@work/kernel';

import { civilDateAt } from '../domain/zoned-time.js';
import type { AttendanceDayState, DayExceptionState } from '../domain/attendance-day-state.js';
import type {
  AttendanceDashboardView,
  AttendanceDayView,
  AttendanceDaySnapshot,
  AttendanceExceptionView,
  PayableSnapshotView,
  TimeEventView,
} from '../contracts/views.js';

import { notFound } from './attendance-context.js';
import { EXCEPTION_ORDERS, type ExceptionOrder } from './attendance-ports.js';
import { DEFAULT_ZONE, resolveExpectation, tenantZone } from './expectation-resolution.js';
import { expectedOn } from './expected-days.js';
import { AttendancePermissions } from './attendance-permissions.js';
import {
  attendanceDayView,
  exceptionView,
  snapshotView,
  timeEventView,
  withoutEvidence,
} from './attendance-views.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';

/**
 * Reading attendance.
 *
 * **Progress and counts are aggregates, never pages of rows.** A dashboard that loaded every day to
 * count the late ones is the read that times out at a customer with three thousand employees, and
 * every count here is computed by the database.
 *
 * **No read joins a person's name.** A queue shows an employment identifier; resolving one is
 * People's read behind People's permission, which is what keeps an attendance screen usable by a
 * shift supervisor without making them a reader of the person register.
 *
 * **The day view carries no device identifier and no coordinate.** Those are on the event view,
 * behind `attendance.event.read`, and the separation is the point (ADR-0055).
 */

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

const boundsOf = (query: {
  readonly page?: number;
  readonly size?: number;
}): {
  readonly page: number;
  readonly size: number;
  readonly limit: number;
  readonly offset: number;
} => {
  const page = Math.max(1, query.page ?? 1);
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, query.size ?? DEFAULT_PAGE_SIZE));

  return { page, size, limit: size, offset: (page - 1) * size };
};

export interface SearchDays extends Query {
  readonly queryName: 'attendance.search-days';
  readonly employmentId?: string;
  readonly state?: string;
  readonly dayKind?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly page?: number;
  readonly size?: number;
}

export const searchDaysHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<SearchDays, PagedResult<AttendanceDayView>> => ({
  queryName: 'attendance.search-days',
  permission: AttendancePermissions.read,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const bounds = boundsOf(query);
      const found = await dependencies.stores.days.search(transaction, {
        limit: bounds.limit,
        offset: bounds.offset,
        ...(query.employmentId === undefined ? {} : { employmentId: query.employmentId }),
        ...(query.state === undefined ? {} : { state: query.state }),
        ...(query.dayKind === undefined ? {} : { dayKind: query.dayKind }),
        ...(query.fromDate === undefined ? {} : { fromDate: query.fromDate }),
        ...(query.toDate === undefined ? {} : { toDate: query.toDate }),
      });

      return success(
        pagedResult(found.items.map(attendanceDayView), bounds.page, bounds.size, found.total),
      );
    }),
});

export interface ReadDay extends Query {
  readonly queryName: 'attendance.read-day';
  readonly employmentId: string;
  readonly attendanceDate: string;
}

/**
 * One day, its events and its exceptions.
 *
 * The events include the superseded ones, deliberately: somebody reviewing a corrected day needs to
 * see what was originally captured, and hiding it would make the correction unauditable from the
 * screen where it matters.
 */
export const readDayHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<ReadDay, AttendanceDaySnapshot> => ({
  queryName: 'attendance.read-day',
  permission: AttendancePermissions.read,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const day = await dependencies.stores.days.byDate(
        transaction,
        query.employmentId,
        query.attendanceDate,
      );

      if (day === undefined) return notFound<AttendanceDaySnapshot>('attendance day');

      const events = await dependencies.stores.events.forDay(
        transaction,
        query.employmentId,
        query.attendanceDate,
      );
      const exceptions = await dependencies.stores.exceptions.forDay(transaction, day.id);
      // `attendance.read` is held by roles (payroll) that have no business with where somebody
      // stood when they clocked in: the evidence goes only with `attendance.event.read`.
      const evidence =
        (await dependencies.permissions?.holds(AttendancePermissions.eventRead)) ?? false;

      return success({
        day: attendanceDayView(day),
        events: events.map((event) =>
          evidence ? timeEventView(event) : withoutEvidence(timeEventView(event)),
        ),
        exceptions: exceptions.map(exceptionView),
      });
    }),
});

export interface SearchEvents extends Query {
  readonly queryName: 'attendance.search-events';
  readonly employmentId?: string;
  readonly source?: string;
  readonly kind?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly page?: number;
  readonly size?: number;
}

/** Raw events. Its own permission, because these carry device evidence a day view does not. */
export const searchEventsHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<SearchEvents, PagedResult<TimeEventView>> => ({
  queryName: 'attendance.search-events',
  permission: AttendancePermissions.eventRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const bounds = boundsOf(query);
      const found = await dependencies.stores.events.search(transaction, {
        limit: bounds.limit,
        offset: bounds.offset,
        ...(query.employmentId === undefined ? {} : { employmentId: query.employmentId }),
        ...(query.source === undefined ? {} : { source: query.source }),
        ...(query.kind === undefined ? {} : { kind: query.kind }),
        ...(query.fromDate === undefined ? {} : { fromDate: query.fromDate }),
        ...(query.toDate === undefined ? {} : { toDate: query.toDate }),
      });

      return success(
        pagedResult(found.items.map(timeEventView), bounds.page, bounds.size, found.total),
      );
    }),
});

export interface SearchExceptions extends Query {
  readonly queryName: 'attendance.search-exceptions';
  /** `newest` (default), `oldest` or `severity`; anything else is the default. */
  readonly order?: string;
  readonly employmentId?: string;
  readonly kind?: string;
  readonly severity?: string;
  readonly state?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly page?: number;
  readonly size?: number;
}

const orderOf = (order: string | undefined): { readonly order?: ExceptionOrder } =>
  EXCEPTION_ORDERS.includes(order as ExceptionOrder) ? { order: order as ExceptionOrder } : {};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const MISSING_PUNCH: ReadonlySet<string> = new Set([
  'missing_clock_in',
  'missing_clock_out',
  'missing_break_end',
]);

/** A missing punch's own punch, by kind and time, when it is this person's. */
const withPunch = async (
  dependencies: AttendanceDependencies,
  transaction: Transaction,
  view: AttendanceExceptionView,
  detail: string | undefined,
): Promise<AttendanceExceptionView> => {
  if (!MISSING_PUNCH.has(view.kind) || detail === undefined || !UUID.test(detail)) return view;
  const event = await dependencies.stores.events.byId(transaction, detail);
  if (event === undefined || event.employmentId !== view.employmentId) return view;
  return { ...view, punch: { eventId: event.id, kind: event.kind, occurredAt: event.occurredAt } };
};

/** The queue an HR administrator lives in. Indexed on exactly the filters it offers. */
export const searchExceptionsHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<SearchExceptions, PagedResult<AttendanceExceptionView>> => ({
  queryName: 'attendance.search-exceptions',
  permission: AttendancePermissions.read,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const bounds = boundsOf(query);
      const found = await dependencies.stores.exceptions.search(transaction, {
        limit: bounds.limit,
        offset: bounds.offset,
        ...orderOf(query.order),
        ...(query.employmentId === undefined ? {} : { employmentId: query.employmentId }),
        ...(query.kind === undefined ? {} : { kind: query.kind }),
        ...(query.severity === undefined ? {} : { severity: query.severity }),
        ...(query.state === undefined ? {} : { state: query.state }),
        ...(query.fromDate === undefined ? {} : { fromDate: query.fromDate }),
        ...(query.toDate === undefined ? {} : { toDate: query.toDate }),
      });

      const views = await Promise.all(
        found.items.map(async (item) =>
          withPunch(dependencies, transaction, exceptionView(item), item.detail),
        ),
      );

      return success(pagedResult(views, bounds.page, bounds.size, found.total));
    }),
});

export interface ReadSnapshots extends Query {
  readonly queryName: 'attendance.read-snapshots';
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly employmentId?: string;
}

/** What Payroll reads. Frozen, sequenced, and reproducible from the digest it carries. */
export const readSnapshotsHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<ReadSnapshots, readonly PayableSnapshotView[]> => ({
  queryName: 'attendance.read-snapshots',
  permission: AttendancePermissions.read,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.snapshots.forPeriod(
        transaction,
        query.periodStart,
        query.periodEnd,
        query.employmentId,
      );

      return success(found.map(snapshotView));
    }),
});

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

/** The most employments the planned count reads, so one screen stays quick. */
const PLANNED_LIMIT = 1000;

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
const plannedWithoutDay = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  onDate: string,
  withDay: ReadonlySet<string>,
): Promise<string[]> => {
  const employments = await dependencies.employment.activeEmployments(PLANNED_LIMIT);
  const found: string[] = [];
  for (const employment of employments) {
    if (withDay.has(employment.employmentId)) continue;
    const resolved = await resolveExpectation(transaction, dependencies, {
      employmentId: employment.employmentId,
      attendanceDate: onDate,
    });
    if (resolved !== undefined && expectedOn(resolved, onDate)) found.push(employment.employmentId);
  }
  return found;
};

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
