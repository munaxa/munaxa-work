import { describe, expect, it } from 'vitest';

import {
  ADMINISTRATOR,
  ask,
  attempt,
  configured,
  send,
  withOpeningBalance,
} from './leave-scenarios.js';
import { datesBetween } from '../domain/leave-year.js';
import type { LeaveRequestView } from '../contracts/views.js';

/**
 * Leave counted against the organization's working week and holidays (walkthrough M-1).
 *
 * The customer in the walkthrough published a leave type and a policy, and every request was
 * refused until they had also built and assigned a work schedule per employee. Here they state one
 * working week, Sunday to Thursday, on an organization calendar, and that is enough.
 */

// Sunday 6 to Saturday 12 December 2026, the walkthrough's own request.
const FROM = '2026-12-06';
const TO = '2026-12-12';
const SUNDAY_TO_THURSDAY = [7, 1, 2, 3, 4];

type Configuration = Awaited<ReturnType<typeof configured>>;

const newTenant = async (): Promise<Configuration> => {
  const configuration = await configured();

  await withOpeningBalance(configuration, 9600);
  // Attendance is reachable but nobody built a schedule: every date is unscheduled.
  configuration.harness.attendance.unscheduled(datesBetween('2026-12-01', '2026-12-31'));
  return configuration;
};

const raise = (configuration: Configuration) =>
  configuration.harness.as(ADMINISTRATOR, () =>
    attempt(configuration.harness, {
      commandName: 'leave.raise-request',
      employmentId: configuration.employmentId,
      leaveTypeId: configuration.leaveTypeId,
      fromDate: FROM,
      toDate: TO,
    }),
  );

const raisedView = async (configuration: Configuration): Promise<LeaveRequestView> =>
  configuration.harness.as(ADMINISTRATOR, async () => {
    const { leaveRequestId } = await send<{ leaveRequestId: string }>(configuration.harness, {
      commandName: 'leave.raise-request',
      employmentId: configuration.employmentId,
      leaveTypeId: configuration.leaveTypeId,
      fromDate: FROM,
      toDate: TO,
    });

    return ask<LeaveRequestView>(configuration.harness, {
      queryName: 'leave.request',
      leaveRequestId,
    });
  });

const reasonOf = (result: Awaited<ReturnType<typeof raise>>): string =>
  result.ok ? '' : JSON.stringify(result.error);

describe('leave against the organization working week', () => {
  it('counts the walkthrough week as five working days with no schedule built', async () => {
    const configuration = await newTenant();

    configuration.harness.calendar.works(SUNDAY_TO_THURSDAY);

    const view = await raisedView(configuration);

    expect(view.days.map((day) => day.onDate)).toEqual([
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
    ]);
    // 40 contracted hours over a five-day week is eight hours a day.
    expect(view.totalMinutes).toBe(5 * 480);
  });

  it('takes a recorded public holiday out of the count', async () => {
    const configuration = await newTenant();

    configuration.harness.calendar.works(SUNDAY_TO_THURSDAY);
    configuration.harness.calendar.holiday('2026-12-08');

    const view = await raisedView(configuration);

    expect(view.days.map((day) => day.onDate)).not.toContain('2026-12-08');
    expect(view.totalMinutes).toBe(4 * 480);
  });

  it('divides the contract by the calendar’s own week, not by five', async () => {
    const configuration = await newTenant();

    configuration.harness.calendar.works([6, 7, 1, 2, 3, 4]);

    const view = await raisedView(configuration);

    expect(view.days).toHaveLength(6);
    // A whole day is one day whatever the contract's daily hours (owner, 13 Dec 2026).
    expect(view.totalMinutes).toBe(6 * 480);
  });

  it('keeps Attendance’s answer wherever a schedule exists', async () => {
    const configuration = await newTenant();
    const { attendance, calendar } = configuration.harness;

    calendar.works(SUNDAY_TO_THURSDAY);
    // A schedule covers the Sunday with a short shift; the rest of the week is unscheduled.
    attendance.unscheduled(datesBetween('2026-12-07', '2026-12-31'));
    const scheduled = {
      onDate: '2026-12-06',
      expected: true,
      expectedMinutes: 300,
      dayKind: 'working',
      zone: 'Asia/Amman',
    };
    const original = attendance.expectedWorkingDays.bind(attendance);

    attendance.expectedWorkingDays = async (employmentId, from, to) => {
      const answer = await original(employmentId, from, to);

      return answer.known ? { known: true, days: [scheduled, ...answer.days] } : answer;
    };

    const view = await raisedView(configuration);

    // The short Sunday is still one whole day of leave (owner, 13 Dec 2026).
    expect(view.totalMinutes).toBe(5 * 480);
  });

  it('names the missing working week instead of "no working date"', async () => {
    const refused = await raise(await newTenant());

    expect(refused.ok).toBe(false);
    expect(reasonOf(refused)).toContain('leave.rejection.no_working_week');
  });

  it('names the missing contracted hours rather than inventing an eight-hour day', async () => {
    const configuration = await newTenant();

    configuration.harness.calendar.works(SUNDAY_TO_THURSDAY);
    configuration.harness.employment.add({
      employmentId: configuration.employmentId,
      status: 'active',
      startDate: '2020-01-01',
    });

    const refused = await raise(configuration);

    expect(reasonOf(refused)).toContain('working_week_needs_contracted_hours');
  });

  it('never lets the calendar stand in for an Attendance outage', async () => {
    const configuration = await newTenant();

    configuration.harness.calendar.works(SUNDAY_TO_THURSDAY);
    configuration.harness.attendance.unknown();

    expect(reasonOf(await raise(configuration))).toContain('no_working_pattern');
  });
});
