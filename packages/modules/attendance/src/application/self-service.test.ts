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
import { recalculate } from './attendance-day-helpers.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceDaySnapshot } from '../contracts/views.js';
import type { OwnPunchRecorded } from './self-service.use-case.js';
import type { OwnAttendanceView } from './self-service-views.js';
import type { AttendanceAudiencePort } from './attendance-audience-port.js';

/**
 * An employee's own attendance from the mobile app (`me/attendance`).
 *
 * Proved through the dispatcher, with the caller's employment coming only from the audience port:
 * nothing the app sends can name another employment, and a retry key can never hand back
 * somebody else's punch.
 */
describe('My attendance (self-service)', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const audienceOf = (employmentId: string | undefined): AttendanceAudiencePort => ({
    ownEmployment: () => Promise.resolve(employmentId),
  });

  /** Two callers in one tenant over the same stores, each with their own identity. */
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

  it('a caller with no linked employment reads nothing and records nothing', async () => {
    const { as, stores } = twoCallers();

    await asTenant(TENANT_A, async () => {
      testClock.value = at;
      const me = as(undefined);
      const view = await ask<OwnAttendanceView>(me, { queryName: 'attendance.my-attendance' });

      expect(view.ok && view.value).toMatchObject({ linked: false, days: [], recentPunches: [] });

      const punch = await send(me, {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'a1b2c3d4e5f6',
      });

      expect(!punch.ok && punch.error).toMatchObject({
        kind: 'conflict',
        reason: 'no_own_employment',
      });
      expect(stores.events.rows).toHaveLength(0);
    });
  });

  it('records a punch for the caller’s own employment only, from the mobile source', async () => {
    const { admin, as, stores } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);
      const someoneElse = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      const punch = await send<OwnPunchRecorded>(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'a1b2c3d4e5f6',
        // An extra field naming another employment is ignored: the command has no such input.
        employmentId: someoneElse,
      });

      expect(punch.ok && punch.value).toMatchObject({
        kind: 'clock_in',
        attendanceDate: '2026-05-04',
        alreadyRecorded: false,
      });
      expect(stores.events.rows).toHaveLength(1);
      expect(stores.events.rows[0]).toMatchObject({ employmentId: mine, source: 'mobile' });
      expect(punch.ok && Object.keys(punch.value)).not.toContain('employmentId');
    });
  });

  it('a retry with the same key is recorded once', async () => {
    const { admin, as, stores } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);
      const command = {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'retry-key-0001',
        reportedAt: at,
        capturedOffline: true,
      };

      testClock.value = at;
      await send(as(mine), command);
      const again = await send<OwnPunchRecorded>(as(mine), command);

      expect(again.ok && again.value.alreadyRecorded).toBe(true);
      expect(stores.events.rows).toHaveLength(1);
    });
  });

  it('another employee reusing my key gets their own punch, never mine', async () => {
    const { admin, as, stores } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);
      const theirs = await anAssignedEmployment(admin, configured);
      const command = {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'shared-key-0001',
      };

      testClock.value = at;
      await send(as(mine), command);
      const other = await send<OwnPunchRecorded>(as(theirs), command);

      expect(other.ok && other.value.alreadyRecorded).toBe(false);
      expect(stores.events.rows.map((row) => row.employmentId).sort()).toEqual(
        [mine, theirs].sort(),
      );
    });
  });

  it('keeps the phone’s location as the punch’s evidence, and never returns it to the employee', async () => {
    const { admin, as, stores } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      const punch = await send<OwnPunchRecorded>(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'located-0001',
        location: {
          latitude: 31.953912,
          longitude: 35.910648,
          accuracyMetres: 12,
          extra: 'dropped',
        },
      });

      expect(punch.ok).toBe(true);
      expect(stores.events.rows[0]).toMatchObject({
        employmentId: mine,
        latitude: 31.9539,
        longitude: 35.9106,
        locationAccuracyMetres: 12,
      });
      expect(JSON.stringify(punch.ok && punch.value)).not.toContain('31.9539');

      const view = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
      });

      expect(JSON.stringify(view.ok && view.value)).not.toContain('31.9539');
    });
  });

  it('a day read shows where a punch was made only to a caller who holds attendance.event.read', async () => {
    const { admin, as } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      await send(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'located-0003',
        location: { latitude: 31.9539, longitude: 35.9106, accuracyMetres: 12 },
      });
      await recalculate(admin);

      // Payroll holds attendance.read without attendance.event.read.
      const payroll = await ask<AttendanceDaySnapshot>(
        as(undefined, [AttendancePermissions.read]),
        {
          queryName: 'attendance.read-day',
          employmentId: mine,
          attendanceDate: '2026-05-04',
        },
      );

      expect(payroll.ok && payroll.value.events).toHaveLength(1);
      expect(JSON.stringify(payroll.ok && payroll.value)).not.toContain('31.9539');
      expect(JSON.stringify(payroll.ok && payroll.value)).not.toContain('locationAccuracyMetres');

      const investigator = await ask<AttendanceDaySnapshot>(
        as(undefined, [AttendancePermissions.read, AttendancePermissions.eventRead]),
        { queryName: 'attendance.read-day', employmentId: mine, attendanceDate: '2026-05-04' },
      );

      expect(investigator.ok && investigator.value.events[0]).toMatchObject({
        latitude: 31.9539,
        longitude: 35.9106,
        locationAccuracyMetres: 12,
      });
    });
  });

  it('records a punch with no location exactly as before, and refuses half a position', async () => {
    const { admin, as, stores } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      const refused = await send(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'located-0002',
        location: { latitude: 91, longitude: 35.9 },
      });

      expect(refused.ok).toBe(false);
      expect(stores.events.rows).toHaveLength(0);

      const plain = await send(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'located-0003',
      });

      expect(plain.ok).toBe(true);
      expect(stores.events.rows[0]?.latitude).toBeUndefined();
    });
  });

  it('refuses kinds it does not know, and keys that are not plain', async () => {
    const { admin, as, stores } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      for (const bad of [
        { kind: 'lunch_start', clientKey: 'a1b2c3d4e5f6' },
        { kind: 'clock_in', clientKey: 'short' },
        { kind: 'clock_in', clientKey: 'has spaces and; semicolons' },
        { kind: 'clock_in', clientKey: 'x'.repeat(65) },
      ]) {
        const result = await send(as(mine), { commandName: 'attendance.record-own-punch', ...bad });

        expect(!result.ok && result.error.kind).toBe('validation');
      }
      expect(stores.events.rows).toHaveLength(0);
    });
  });

  it('needs the own-punch permission, and the own-read permission to read', async () => {
    const { admin, as } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);
      const withoutPunch = ALL.filter((p) => p !== AttendancePermissions.eventRecordOwn);
      const withoutRead = ALL.filter((p) => p !== AttendancePermissions.readOwn);

      testClock.value = at;
      const punch = await send(as(mine, withoutPunch), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'a1b2c3d4e5f6',
      });
      const read = await ask(as(mine, withoutRead), { queryName: 'attendance.my-attendance' });

      expect(!punch.ok && punch.error.kind).toBe('forbidden');
      expect(!read.ok && read.error.kind).toBe('forbidden');
    });
  });

  it('reads my days and today’s punches, and nobody else’s', async () => {
    const { admin, as } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);
      const theirs = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      const clockIn = (clientKey: string) => ({
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey,
      });

      await send(as(mine), clockIn('mine-in-0001'));
      await send(as(theirs), clockIn('their-in-001'));
      await recalculate(admin);

      const view = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
      });

      expect(view.ok).toBe(true);
      if (!view.ok) return;
      expect(view.value).toMatchObject({ linked: true, today: '2026-05-04', toDate: '2026-05-04' });
      expect(view.value.fromDate).toBe('2026-04-28');
      expect(view.value.recentPunches).toHaveLength(1);
      expect(view.value.recentPunches[0]).toMatchObject({ kind: 'clock_in' });
      expect(JSON.stringify(view.value)).not.toContain(theirs);
    });
  });

  it('shows a clock in and clock out on my days straight away, with no reconciliation run (owner, 8 Dec 2026)', async () => {
    const { admin, as } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      await send(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_in',
        clientKey: 'mine-in-0002',
      });
      testClock.value = new Date('2026-05-04T13:00:00Z');
      await send(as(mine), {
        commandName: 'attendance.record-own-punch',
        kind: 'clock_out',
        clientKey: 'mine-out-002',
      });

      const view = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
      });

      expect(view.ok).toBe(true);
      if (!view.ok) return;
      const today = view.value.days.find((day) => day.attendanceDate === '2026-05-04');
      expect(today?.firstInAt).toEqual(at);
      expect(today?.lastOutAt).toEqual(new Date('2026-05-04T13:00:00Z'));
      expect(today?.workedMinutes).toBeGreaterThan(0);
    });
  });

  it('tells me the next morning that I forgot to clock out, until HR fixes it (owner, 9 Dec 2026)', async () => {
    const { admin, as } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);
      const theirs = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      for (const [who, key] of [
        [mine, 'mine-in-0003'],
        [theirs, 'their-in-003'],
      ] as const) {
        await send(as(who), {
          commandName: 'attendance.record-own-punch',
          kind: 'clock_in',
          clientKey: key,
        });
      }

      const sameDay = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
      });
      expect(sameDay.ok && sameDay.value.missedPunches).toEqual([]);

      testClock.value = new Date('2026-05-05T05:00:00Z');
      const nextMorning = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
      });
      expect(nextMorning.ok && nextMorning.value.missedPunches).toEqual([
        { attendanceDate: '2026-05-04', kind: 'missing_clock_out' },
      ]);
    });
  });

  it('never reads more than 31 days at once', async () => {
    const { admin, as } = twoCallers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      testClock.value = at;
      const view = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
        fromDate: '2025-01-01',
        toDate: '2026-05-04',
      });

      expect(view.ok && view.value.fromDate).toBe('2026-04-04');
    });
  });
});
