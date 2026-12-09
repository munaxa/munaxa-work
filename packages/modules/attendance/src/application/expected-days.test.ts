import { beforeEach, describe, expect, it } from 'vitest';

import {
  aConfiguredSchedule,
  anAssignedEmployment,
  asTenant,
  harnessFor,
  send,
  testClock,
  TENANT_A,
} from './attendance-test-harness.js';
import { readDay } from './attendance-day-helpers.js';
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
});
