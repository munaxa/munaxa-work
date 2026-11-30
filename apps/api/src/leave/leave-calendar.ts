import { runWithServiceGrant, type HandlerFailure, type Query, type Result } from '@work/kernel';
import type { ReadWorkingCalendar, WorkingCalendarView } from '@work/organization';
import type { WorkingCalendar, WorkingCalendarPort } from '@work/leave';

import type { Asking } from '../payroll/asking.js';

/**
 * Organization's working week and holidays, asked one question for Leave (walkthrough M-1).
 *
 * **One published read, under one bounded grant** (`organization.calendar.read`), the same shape
 * as the Employment and Attendance adapters beside it. It reads configuration, not personal data.
 *
 * **Every failure is "no calendar".** Leave then uses Attendance's answer unchanged and, where that
 * is empty too, refuses by name (`no_working_week`). A calendar outage never makes a working day
 * out of a rest day, and never makes leave cheaper or dearer than the schedule says.
 */

const CALENDAR_READ = 'organization.calendar.read';

export class LeaveWorkingCalendarDirectory implements WorkingCalendarPort {
  public constructor(private readonly dispatcher: Asking) {}

  public async calendarFor(
    unitId: string | undefined,
    from: string,
    to: string,
  ): Promise<WorkingCalendar | undefined> {
    try {
      const result: Result<WorkingCalendarView, HandlerFailure> = await runWithServiceGrant(
        {
          module: 'leave',
          // Raising and deciding both count the duration, so the label names the reading itself.
          operation: 'leave.count-working-days',
          permits: [CALENDAR_READ],
          reason:
            'reading the working week and public holidays a leave duration is counted against',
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
        zone: result.value.timeZone ?? 'UTC',
        workingDaysPerWeek: result.value.workingDays.length,
        days: result.value.days,
      };
    } catch {
      return undefined;
    }
  }
}
