import { beforeEach, describe, expect, it } from 'vitest';

import {
  aConfiguredSchedule,
  anAssignedEmployment,
  ask,
  asTenant,
  harnessFor,
  send,
  testClock,
  TENANT_A,
} from './attendance-test-harness.js';
import { readDay } from './attendance-day-helpers.js';
import type { AttendanceDashboardView, PlanView } from '../contracts/views.js';
import type { ExpectedDaysOpened } from './expected-days.js';

/**
 * Audit C-3 (9 Dec 2026): somebody scheduled to work who never came used to have no day at all.
 * The hourly housekeeping and the operator command open the day, and the ordinary calculation finds
 * the absence.
 */
describe('Days nobody punched on', () => {
  beforeEach(() => {
    testClock.reset();
  });

  it('opens and calculates an expected day with no punch, once', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(harness);
      const employmentId = await anAssignedEmployment(harness, configured);

      harness.leave.noLeave();
      testClock.value = new Date('2026-05-05T06:00:00Z');

      const first = await send<ExpectedDaysOpened>(harness, {
        commandName: 'attendance.open-expected-days',
        employmentId,
        from: '2026-05-04',
        to: '2026-05-04',
      });
      const again = await send<ExpectedDaysOpened>(harness, {
        commandName: 'attendance.open-expected-days',
        employmentId,
        from: '2026-05-04',
        to: '2026-05-04',
      });
      const day = await readDay(harness, employmentId);

      expect(first).toEqual({ ok: true, value: { employments: 1, opened: 1, calculated: 1 } });
      expect(again).toEqual({ ok: true, value: { employments: 1, opened: 0, calculated: 0 } });
      expect(day.day.state).toBe('calculated');
      expect(day.day.absenceMinutes).toBe(day.day.expectedMinutes);
      expect(day.exceptions.map((one) => one.kind)).toContain('absent_unexplained');
    });
  });

  it('opens nothing before the employment starts', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(harness);
      const employmentId = await anAssignedEmployment(harness, configured, {
        startDate: '2026-05-10',
      });

      const result = await send<ExpectedDaysOpened>(harness, {
        commandName: 'attendance.open-expected-days',
        employmentId,
        from: '2026-05-04',
        to: '2026-05-05',
      });

      expect(result).toEqual({ ok: true, value: { employments: 1, opened: 0, calculated: 0 } });
    });
  });

  it('counts on the overview the people the plan expects who have not punched yet', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(harness);
      await anAssignedEmployment(harness, configured);
      testClock.value = new Date('2026-05-04T05:00:00Z');

      const plain = await ask<AttendanceDashboardView>(harness, {
        queryName: 'attendance.dashboard',
        onDate: '2026-05-04',
      });
      const planned = await ask<AttendanceDashboardView>(harness, {
        queryName: 'attendance.dashboard',
        onDate: '2026-05-04',
        planned: true,
      });

      expect(plain.ok && plain.value.expected).toBe(0);
      expect(planned.ok && planned.value.expected).toBe(1);
      expect(planned.ok && planned.value.expectedWithoutDay).toBe(1);
      expect(planned.ok && planned.value.present).toBe(0);
    });
  });

  it('reads the plan for the Shift roster report: the rota day by day', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(harness);
      const employmentId = await anAssignedEmployment(harness, configured);

      const plan = await ask<PlanView>(harness, {
        queryName: 'attendance.read-plan',
        from: '2026-05-04',
        to: '2026-05-10',
      });
      const tooLong = await ask<PlanView>(harness, {
        queryName: 'attendance.read-plan',
        from: '2026-05-01',
        to: '2026-06-30',
      });

      expect(plan.ok).toBe(true);
      const days = plan.ok
        ? plan.value.people.find((one) => one.employmentId === employmentId)
        : undefined;
      expect(days?.days).toHaveLength(7);
      expect(days?.days[0]).toMatchObject({ date: '2026-05-04', kind: 'shift' });
      expect(days?.days.some((day) => day.kind === 'rest')).toBe(true);
      expect(tooLong.ok).toBe(false);
    });
  });
});
