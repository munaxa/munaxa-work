import { success, type Query, type QueryHandler, type Transaction } from '@work/kernel';

import type { OrganizationCalendarState } from '../domain/organization-calendar.js';
import type { CalendarDayKind, IsoWeekday } from '../domain/organization-vocabulary.js';
import { ancestorsOf, loadPlacementIndex } from './hierarchy.js';
import { OrganizationPermissions } from './organization-permissions.js';
import type { OrganizationDependencies } from './organization-dependencies.js';

/**
 * The working week and the public holidays that apply to one part of the organization, date by date.
 *
 * **One setting, read by everybody who needs it.** A tenant states its working week and its
 * holidays once, on an organization calendar, and Leave counts a request against it without asking
 * the tenant to build a work schedule per employee first (walkthrough M-1). Attendance keeps its
 * own roster and schedule engine; this is the answer for a date neither of them has an opinion on.
 *
 * **Which calendar applies is the nearest one up the tree.** The unit's own calendar, then its
 * parent's, and so on to the root, then the tenant-wide calendar (no unit). Only an `active`
 * calendar in force on the first date of the range is used, so a range is answered against one
 * calendar rather than half against one and half against another.
 *
 * **No calendar is a plain answer, not an invented week.** The view says `calendarId` is absent and
 * lists no days, and the caller refuses with a message naming the missing setting. This module
 * still knows no weekend and no holiday of its own (00B).
 *
 * Bounded like Attendance's working-day read: a range longer than about a year is refused.
 */

export interface ReadWorkingCalendar extends Query {
  readonly queryName: 'organization.working-calendar';
  /** The unit to start from. Absent asks for the tenant-wide calendar only. */
  readonly unitId?: string;
  readonly from: string;
  readonly to: string;
}

export interface WorkingCalendarDayView {
  readonly onDate: string;
  readonly working: boolean;
  /** `working` | `rest` from the week; `holiday` | `non-working` | `working` from a dated exception. */
  readonly kind: CalendarDayKind | 'rest';
  readonly name?: Readonly<Record<string, string>>;
}

export interface WorkingCalendarView {
  readonly calendarId?: string;
  readonly calendarCode?: string;
  readonly timeZone?: string;
  readonly workingDays: readonly IsoWeekday[];
  readonly days: readonly WorkingCalendarDayView[];
}

const MAX_RANGE_DAYS = 400;
const MILLISECONDS_PER_DAY = 86_400_000;
const ISO_SUNDAY = 7;
const NONE: WorkingCalendarView = { workingDays: [], days: [] };

export const readWorkingCalendarHandler = (
  dependencies: OrganizationDependencies,
): QueryHandler<ReadWorkingCalendar, WorkingCalendarView> => ({
  queryName: 'organization.working-calendar',
  permission: OrganizationPermissions.calendarRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const dates = datesBetween(query.from, query.to);

      if (dates.length === 0) {
        return {
          ok: false as const,
          error: {
            kind: 'rejected' as const,
            reason: 'organization.rejection.calendar_period_out_of_range',
          },
        };
      }

      const calendar = await calendarFor(transaction, dependencies, query.unitId, query.from);

      if (calendar === undefined) return success(NONE);

      const exceptions = await dependencies.stores.calendars.daysBetween(
        transaction,
        calendar.id,
        query.from,
        query.to,
      );
      const byDate = new Map(exceptions.map((day) => [day.onDate, day] as const));

      return success({
        calendarId: calendar.id,
        calendarCode: calendar.code,
        timeZone: calendar.timeZone,
        workingDays: calendar.workingDays,
        days: dates.map((onDate): WorkingCalendarDayView => {
          const exception = byDate.get(onDate);

          if (exception !== undefined) {
            return {
              onDate,
              working: exception.kind === 'working',
              kind: exception.kind,
              name: { ...exception.name },
            };
          }

          const worked = calendar.workingDays.includes(isoWeekdayOf(onDate));

          return { onDate, working: worked, kind: worked ? 'working' : 'rest' };
        }),
      });
    }),
});

/** The nearest active calendar in force on the date: the unit, its ancestors, then tenant-wide. */
const calendarFor = async (
  transaction: Transaction,
  dependencies: OrganizationDependencies,
  unitId: string | undefined,
  onDate: string,
): Promise<OrganizationCalendarState | undefined> => {
  const asOf = new Date(`${onDate}T00:00:00.000Z`);
  const inForce = (await dependencies.stores.calendars.list(transaction)).filter(
    (calendar) => calendar.status === 'active' && effectiveOn(calendar, asOf),
  );
  const chain =
    unitId === undefined
      ? []
      : [
          unitId,
          ...ancestorsOf(
            await loadPlacementIndex(dependencies.stores.placements, transaction),
            unitId,
            asOf,
          ),
        ];

  for (const candidate of chain) {
    const found = nearest(inForce.filter((calendar) => calendar.unitId === candidate));

    if (found !== undefined) return found;
  }
  return nearest(inForce.filter((calendar) => calendar.unitId === undefined));
};

/** Two calendars on one unit: the one that took effect most recently wins, then by code. */
const nearest = (
  calendars: readonly OrganizationCalendarState[],
): OrganizationCalendarState | undefined =>
  [...calendars].sort(
    (left, right) =>
      right.effectiveFrom.getTime() - left.effectiveFrom.getTime() ||
      left.code.localeCompare(right.code),
  )[0];

const effectiveOn = (calendar: OrganizationCalendarState, asOf: Date): boolean =>
  calendar.effectiveFrom.getTime() <= asOf.getTime() &&
  (calendar.effectiveTo === undefined || asOf.getTime() < calendar.effectiveTo.getTime());

const isoWeekdayOf = (onDate: string): IsoWeekday =>
  (new Date(`${onDate}T00:00:00Z`).getUTCDay() || ISO_SUNDAY) as IsoWeekday;

/** The dates of the range, or none when it is malformed, reversed or longer than the bound. */
const datesBetween = (from: string, to: string): readonly string[] => {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const dates: string[] = [];

  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];
  if ((end - start) / MILLISECONDS_PER_DAY >= MAX_RANGE_DAYS) return [];

  for (let at = start; at <= end; at += MILLISECONDS_PER_DAY) {
    dates.push(new Date(at).toISOString().slice(0, 10));
  }
  return dates;
};
