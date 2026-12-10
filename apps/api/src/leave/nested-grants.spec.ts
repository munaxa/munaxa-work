import 'reflect-metadata';

import {
  runInContext,
  runWithServiceGrant,
  success,
  uuidV7,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';
import { describe, expect, it } from 'vitest';

import { PayrollLeaveSource } from '../payroll/payroll-period-sources.js';
import { LeaveWorkingDayDirectory } from './leave.composition.js';

/**
 * Owner test, 10 Dec 2026: every leave request and every payroll calculation answered 500 with
 * "A service grant for attendance was entered inside another". Leave asks Attendance for working
 * days under its own grant, and Attendance then reads the employment and the working calendar
 * under grants of its own; Payroll asks Leave for the period, and Leave then reads working days and
 * leavers' jobs. The outer grant now names everything those inner reads need, so they run under it.
 *
 * The fake answers each question the way the real module does at that point: by entering the same
 * grants the real adapters enter. Before the fix, these threw.
 */

const TENANT = uuidV7();
const EMPLOYMENT_READ = 'employment.employment.read';
const CALENDAR_READ = 'organization.calendar.read';
const ATTENDANCE_READ = 'attendance.read';

const inner = (module: string, permission: string): void =>
  runWithServiceGrant(
    { module, operation: `${module}.read`, permits: [permission], reason: 'test' },
    () => undefined,
  );

/** Attendance's answer to "which days does this job work": it reads the job and the calendar. */
const attendance = {
  ask: <TResult>(_query: Query): Promise<Result<TResult, HandlerFailure>> => {
    inner('attendance', EMPLOYMENT_READ);
    inner('attendance', CALENDAR_READ);
    return Promise.resolve(success({ days: [] } as TResult));
  },
};

/** Leave's answer to "the period's leave": working days through Attendance, leavers' jobs. */
const leave = {
  ask: <TResult>(_query: Query): Promise<Result<TResult, HandlerFailure>> => {
    inner('leave', ATTENDANCE_READ);
    inner('attendance', EMPLOYMENT_READ);
    inner('attendance', CALENDAR_READ);
    inner('leave', EMPLOYMENT_READ);
    return Promise.resolve(success({ items: [] } as TResult));
  },
};

const asUser = <TResult>(work: () => TResult): TResult =>
  runInContext({ tenantId: TENANT, correlationId: 'corr-1', actor: 'user:hr' }, work);

describe('grants that reach through another module', () => {
  it('lets Leave count working days, which Attendance resolves against the job and calendar', async () => {
    const days = await asUser(() =>
      new LeaveWorkingDayDirectory(attendance).expectedWorkingDays(
        uuidV7(),
        '2026-12-14',
        '2026-12-15',
      ),
    );

    expect(days).toEqual({ known: true, days: [] });
  });

  it("lets Payroll read the period's leave, which Leave resolves through Attendance", async () => {
    const answer = await asUser(() =>
      new PayrollLeaveSource(leave).factsFor([uuidV7()], {
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      }),
    );

    expect(answer).toMatchObject({ known: true });
  });
});
