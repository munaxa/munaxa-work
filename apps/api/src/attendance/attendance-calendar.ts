import { runWithServiceGrant, type HandlerFailure, type Query, type Result } from '@work/kernel';
import type { AttendanceCalendar, AttendanceCalendarPort } from '@work/attendance';
import type { ReadWorkingCalendar, WorkingCalendarView } from '@work/organization';

import type { Asking } from '../payroll/asking.js';

/**
 * Organization's zone and holidays, asked one question for Attendance (attendance audit, 9 Dec
 * 2026). The same read Leave makes (`leave-calendar.ts`), under the same one bounded grant
 * (`organization.calendar.read`): configuration, not personal data.
 *
 * Before this, an employee with no schedule had their punches dated in UTC, and a public holiday
 * on a scheduled working day read as an absence. **Every failure is "no calendar"**: the schedule's
 * answer stands, and nothing about a day is invented from an outage.
 */

const CALENDAR_READ = 'organization.calendar.read';

/** Organization's kinds that mean "nobody is expected at work". */
const NOT_WORKING = new Set(['holiday', 'non-working']);

export class AttendanceCalendarDirectory implements AttendanceCalendarPort {
  public constructor(private readonly dispatcher: Asking) {}

  public async calendarFor(
    unitId: string | undefined,
    from: string,
    to: string,
  ): Promise<AttendanceCalendar | undefined> {
    try {
      const result: Result<WorkingCalendarView, HandlerFailure> = await runWithServiceGrant(
        {
          module: 'attendance',
          operation: 'attendance.calculate-day',
          permits: [CALENDAR_READ],
          reason: 'reading the time zone and public holidays an attendance day is calculated in',
        },
        () =>
          this.dispatcher.ask<WorkingCalendarView>({
            queryName: 'organization.working-calendar',
            ...(unitId === undefined ? {} : { unitId }),
            from,
            to,
          } satisfies ReadWorkingCalendar as Query),
      );

      if (!result.ok || result.value.calendarId === undefined) return undefined;
      return {
        ...(result.value.timeZone === undefined ? {} : { zone: result.value.timeZone }),
        holidays: result.value.days
          .filter((day) => NOT_WORKING.has(day.kind))
          .map((day) => day.onDate),
      };
    } catch {
      return undefined;
    }
  }
}
