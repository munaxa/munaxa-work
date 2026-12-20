import { beforeEach, describe, expect, it } from 'vitest';

import type { ScheduleView, ShiftView } from '../contracts/views.js';

import {
  aConfiguredSchedule,
  anAssignedEmployment,
  ask,
  asTenant,
  harnessFor,
  send,
  testClock,
  TENANT_A,
  type Harness,
} from './attendance-test-harness.js';
import { punch, punchAt, readDay, recalculate } from './attendance-day-helpers.js';

/**
 * Changing a shift or a rota from a date (owner test 20 Dec 2026). Days before the date keep the
 * times they were worked out with; days from the date use the new ones.
 */

const shifts = async (harness: Harness): Promise<readonly ShiftView[]> => {
  const listed = await ask<readonly ShiftView[]>(harness, { queryName: 'attendance.list-shifts' });
  if (!listed.ok) throw new Error('could not list shifts');
  return listed.value;
};

const schedules = async (harness: Harness): Promise<readonly ScheduleView[]> => {
  const listed = await ask<readonly ScheduleView[]>(harness, {
    queryName: 'attendance.list-schedules',
  });
  if (!listed.ok) throw new Error('could not list schedules');
  return listed.value;
};

describe('Changing a shift from a date', () => {
  beforeEach(() => {
    testClock.reset();
  });

  it('keeps past days on the old times and moves days from the date to the new ones', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(harness);
      const employmentId = await anAssignedEmployment(harness, configured);

      await punch(harness, employmentId, 'clock_in', punchAt('08:00', '2026-05-04'));
      await punch(harness, employmentId, 'clock_out', punchAt('17:00', '2026-05-04'));
      await punch(harness, employmentId, 'clock_in', punchAt('09:00', '2026-05-11'));
      await punch(harness, employmentId, 'clock_out', punchAt('18:00', '2026-05-11'));
      await recalculate(harness);

      const old = (await shifts(harness)).find((one) => one.shiftId === configured.shiftId);
      testClock.value = new Date('2026-05-06T09:00:00Z');
      const changed = await send<{ id: string; rotasMoved: number; peopleMoved: number }>(harness, {
        commandName: 'attendance.change-shift',
        shiftId: configured.shiftId,
        expectedVersion: old?.version ?? 0,
        effectiveFrom: '2026-05-08',
        name: { en: 'Day shift', ar: 'الوردية الصباحية' },
        kind: 'fixed',
        startLocal: '09:00',
        endLocal: '18:00',
      });

      expect(changed.ok).toBe(true);
      expect(changed.ok && changed.value.rotasMoved).toBe(1);
      expect(changed.ok && changed.value.peopleMoved).toBe(1);
      await recalculate(harness);

      const before = await readDay(harness, employmentId, '2026-05-04');
      const after = await readDay(harness, employmentId, '2026-05-11');

      // Riyadh is UTC+3: 08:00 there is 05:00Z, 09:00 is 06:00Z.
      expect(new Date(String(before.day.expectedStartAt)).toISOString()).toBe(
        '2026-05-04T05:00:00.000Z',
      );
      expect(new Date(String(after.day.expectedStartAt)).toISOString()).toBe(
        '2026-05-11T06:00:00.000Z',
      );

      const listed = await shifts(harness);
      expect(listed.find((one) => one.shiftId === configured.shiftId)?.status).toBe('superseded');
      expect(listed.find((one) => changed.ok && one.shiftId === changed.value.id)?.status).toBe(
        'published',
      );
      expect((await schedules(harness)).filter((one) => one.status === 'published')).toHaveLength(
        1,
      );
    });
  });

  it('refuses a change dated more than a month back', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(harness);
      const refused = await send(harness, {
        commandName: 'attendance.change-shift',
        shiftId: configured.shiftId,
        expectedVersion: 1,
        effectiveFrom: '2026-01-01',
        name: { en: 'Day shift', ar: 'الوردية الصباحية' },
        kind: 'fixed',
        startLocal: '09:00',
        endLocal: '18:00',
      });

      expect(refused.ok).toBe(false);
    });
  });

  it('refuses a change by somebody who may not publish shifts', async () => {
    const owner = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(owner);
      const clerk = harnessFor(TENANT_A, ['attendance.schedule.manage']);
      const refused = await send(clerk, {
        commandName: 'attendance.change-shift',
        shiftId: configured.shiftId,
        expectedVersion: 1,
        effectiveFrom: '2026-05-08',
        name: { en: 'Day shift', ar: 'الوردية الصباحية' },
        kind: 'fixed',
        startLocal: '09:00',
        endLocal: '18:00',
      });

      expect(refused.ok === false && refused.error.kind).toBe('forbidden');
    });
  });
});

describe('Changing a rota from a date', () => {
  beforeEach(() => {
    testClock.reset();
  });

  it('moves the people on it to the new version from the date', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(harness);
      const employmentId = await anAssignedEmployment(harness, configured);
      const rota = (await schedules(harness)).find(
        (one) => one.scheduleId === configured.scheduleId,
      );
      const changed = await send<{ id: string; peopleMoved: number }>(harness, {
        commandName: 'attendance.change-schedule',
        scheduleId: configured.scheduleId,
        expectedVersion: rota?.version ?? 0,
        effectiveFrom: '2026-05-11',
        name: { en: 'Four days', ar: 'أربعة أيام' },
        // Monday to Thursday only from the eleventh: Friday becomes a rest day.
        placements: [0, 1, 2, 3].map((cyclePosition) => ({
          cyclePosition,
          shiftId: configured.shiftId,
        })),
      });

      expect(changed.ok).toBe(true);
      expect(changed.ok && changed.value.peopleMoved).toBe(1);

      await punch(harness, employmentId, 'clock_in', punchAt('08:00', '2026-05-08'));
      await punch(harness, employmentId, 'clock_in', punchAt('08:00', '2026-05-15'));
      await recalculate(harness);

      expect((await readDay(harness, employmentId, '2026-05-08')).day.dayKind).toBe('working');
      expect((await readDay(harness, employmentId, '2026-05-15')).day.dayKind).toBe('rest');
    });
  });

  it('refuses a day outside the cycle and writes nothing (security review M-1)', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(harness);
      const before = await schedules(harness);
      const rota = before.find((one) => one.scheduleId === configured.scheduleId);
      const changed = await send(harness, {
        commandName: 'attendance.change-schedule',
        scheduleId: configured.scheduleId,
        expectedVersion: rota?.version ?? 0,
        effectiveFrom: '2026-05-11',
        name: { en: 'Too long', ar: 'طويل' },
        placements: [0, 365].map((cyclePosition) => ({
          cyclePosition,
          shiftId: configured.shiftId,
        })),
      });

      expect(changed.ok).toBe(false);
      const after = await schedules(harness);
      expect(after).toHaveLength(before.length);
      expect(after.find((one) => one.scheduleId === configured.scheduleId)?.status).toBe(
        'published',
      );
    });
  });
});
