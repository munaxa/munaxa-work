import type { EmploymentForLeave, WorkingDay, WorkingDays } from './leave-ports.js';

/**
 * The organization's working week and public holidays, for the dates nobody scheduled.
 *
 * **Why it exists (walkthrough M-1).** A new customer who set up a leave type and a policy could not
 * book a single day until they had also published an attendance policy and built and assigned a
 * work schedule to every employee, and the refusal did not say so. Most small companies run one
 * working week and one list of holidays; they state it once on an organization calendar, and Leave
 * now counts against it.
 *
 * **Attendance still wins wherever it has an answer.** Only a date Attendance reports as
 * `unscheduled` (no roster entry and no schedule assignment) is filled from the calendar; when
 * Attendance cannot be asked at all, nothing is filled. A rota, a shift pattern or a one-off roster entry is never
 * overridden. Attendance's own timesheets are untouched: this is how Leave counts, not a schedule.
 *
 * **A day's length comes from the contract, divided by the calendar's own week.** Contracted weekly
 * hours over the number of working weekdays the calendar names, so a six-day week gives a sixth,
 * not a fifth. Where Employment does not know the contracted hours the fallback does not invent an
 * eight-hour day; it reports that, and the refusal names the missing contract figure (§18).
 */

export interface WorkingCalendarDay {
  readonly onDate: string;
  readonly working: boolean;
  /** `working` | `rest` | `holiday` | `non-working`, Organization's vocabulary. */
  readonly kind: string;
}

export interface WorkingCalendar {
  readonly zone: string;
  /** How many ISO weekdays the calendar's ordinary week works. */
  readonly workingDaysPerWeek: number;
  readonly days: readonly WorkingCalendarDay[];
}

export interface WorkingCalendarPort {
  /** The calendar that applies to a unit (nearest up the tree, then tenant-wide), or none. */
  calendarFor(
    unitId: string | undefined,
    from: string,
    to: string,
  ): Promise<WorkingCalendar | undefined>;
}

/** For a composition without Organization: there is never a calendar, and nothing changes. */
export const noWorkingCalendar: WorkingCalendarPort = {
  calendarFor: () => Promise.resolve(undefined),
};

export type CalendarOutcome =
  | { readonly kind: 'unchanged'; readonly answer: WorkingDays }
  | { readonly kind: 'filled'; readonly answer: WorkingDays }
  /** A calendar applies but the contracted hours are unknown, so no day has a length. */
  | { readonly kind: 'needs-contracted-hours' }
  /** Nothing is scheduled and no calendar applies: the tenant has stated no working week at all. */
  | { readonly kind: 'no-working-week' };

const MINUTES_PER_HOUR = 60;

export const withWorkingCalendar = async (
  port: WorkingCalendarPort,
  employment: EmploymentForLeave,
  answer: WorkingDays,
  range: { readonly from: string; readonly to: string },
): Promise<CalendarOutcome> => {
  // Attendance unreachable is not "nothing scheduled": the dates may be on a rota nobody could
  // read, so the calendar never stands in for an outage and `no_working_pattern` still refuses.
  if (!answer.known) return { kind: 'unchanged', answer };

  const known = answer.days;

  if (!known.some(isUnscheduled)) return { kind: 'unchanged', answer };

  const calendar = await port.calendarFor(employment.unitId, range.from, range.to);

  if (calendar === undefined || calendar.days.length === 0) {
    // Nothing scheduled anywhere is a tenant that has stated no working week.
    return known.every(isUnscheduled) ? { kind: 'no-working-week' } : { kind: 'unchanged', answer };
  }

  const minutes = dayMinutes(employment, calendar);

  if (minutes === undefined) return { kind: 'needs-contracted-hours' };

  const byDate = new Map(known.map((day) => [day.onDate, day] as const));
  const days = calendar.days.map((day): WorkingDay => {
    const scheduled = byDate.get(day.onDate);

    if (scheduled !== undefined && !isUnscheduled(scheduled)) return scheduled;
    return {
      onDate: day.onDate,
      expected: day.working,
      expectedMinutes: day.working ? minutes : 0,
      dayKind: day.working ? 'working' : calendarDayKind(day.kind),
      zone: calendar.zone,
    };
  });

  return { kind: 'filled', answer: { known: true, days } };
};

const isUnscheduled = (day: WorkingDay): boolean => day.dayKind === 'unscheduled';

/** Attendance's vocabulary for an excluded date: a holiday stays a holiday, the rest are rest. */
const calendarDayKind = (kind: string): string => (kind === 'holiday' ? 'holiday' : 'rest');

const dayMinutes = (
  employment: EmploymentForLeave,
  calendar: WorkingCalendar,
): number | undefined => {
  const hours = employment.workingHoursPerWeek;

  if (hours === undefined || hours <= 0 || calendar.workingDaysPerWeek <= 0) return undefined;
  return Math.round((hours * MINUTES_PER_HOUR) / calendar.workingDaysPerWeek);
};
