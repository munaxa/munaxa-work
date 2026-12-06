import { beforeEach, describe, expect, it } from 'vitest';

import { inMemoryAttendanceStores } from './in-memory-definitions.js';
import {
  aConfiguredSchedule,
  ALL,
  anAssignedEmployment,
  ask,
  asTenant,
  FakeEmployment,
  FakeLeave,
  harnessWithStores,
  send,
  testClock,
  TENANT_A,
  type Harness,
} from './attendance-test-harness.js';
import type { OwnPunchRecorded } from './self-service.use-case.js';
import type { OwnAttendanceView } from './self-service-views.js';
import type { AttendanceAudiencePort } from './attendance-audience-port.js';

/**
 * What an employee's own punch was for (owner ask, 6 Dec 2026: "to know what the clock was for"):
 * a break, stepping out on hourly leave and coming back, or overtime, beside ordinary work.
 */
describe('My punches say what they were for (self-service)', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const audienceOf = (employmentId: string | undefined): AttendanceAudiencePort => ({
    ownEmployment: () => Promise.resolve(employmentId),
  });

  const twoCallers = () => {
    const stores = inMemoryAttendanceStores();
    const employment = new FakeEmployment();
    const leave = new FakeLeave();
    const admin = harnessWithStores(TENANT_A, stores, ALL, { employment, leave });
    const as = (own: string | undefined, granted: readonly string[] = ALL): Harness =>
      harnessWithStores(TENANT_A, stores, granted, {
        employment,
        leave,
        audience: audienceOf(own),
      });
    return { admin, as, stores };
  };

  const at = new Date('2026-05-04T05:00:00Z'); // 08:00 in Riyadh, a Monday.

  it('records what a punch was for: a break, hourly leave or overtime (owner ask, 6 Dec 2026)', async () => {
    const { admin, as } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      const punches = [
        { kind: 'clock_in', clientKey: 'purpose-0001' },
        { kind: 'break_start', clientKey: 'purpose-0002' },
        { kind: 'break_end', clientKey: 'purpose-0003' },
        { kind: 'clock_out', purpose: 'hourly_leave', clientKey: 'purpose-0004' },
        { kind: 'clock_in', purpose: 'hourly_leave', clientKey: 'purpose-0005' },
        { kind: 'clock_in', purpose: 'overtime', clientKey: 'purpose-0006' },
      ];
      for (const [index, punch] of punches.entries()) {
        testClock.value = new Date(at.getTime() + index * 60_000);
        const result = await send<OwnPunchRecorded>(as(mine), {
          commandName: 'attendance.record-own-punch',
          ...punch,
        });

        expect(result.ok).toBe(true);
      }

      const view = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
      });

      expect(view.ok).toBe(true);
      if (!view.ok) return;
      expect(view.value.recentPunches.map((p) => [p.kind, p.purpose])).toEqual([
        ['clock_in', undefined],
        ['break_start', undefined],
        ['break_end', undefined],
        ['clock_out', 'hourly_leave'],
        ['clock_in', 'hourly_leave'],
        ['clock_in', 'overtime'],
      ]);
    });
  });

  it('refuses a purpose it does not know, or a purpose on a break', async () => {
    const { admin, as, stores } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      for (const bad of [
        { kind: 'clock_in', purpose: 'lunch', clientKey: 'a1b2c3d4e5f6' },
        { kind: 'break_start', purpose: 'overtime', clientKey: 'a1b2c3d4e5f7' },
      ]) {
        const result = await send(as(mine), { commandName: 'attendance.record-own-punch', ...bad });

        expect(!result.ok && result.error.kind).toBe('validation');
      }
      expect(stores.events.rows).toHaveLength(0);
    });
  });
});
