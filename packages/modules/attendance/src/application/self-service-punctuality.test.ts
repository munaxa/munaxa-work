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
import { withPunctuality, type OwnAttendanceView, type OwnDayView } from './self-service-views.js';
import type { AttendanceAudiencePort } from './attendance-audience-port.js';

/**
 * Late and early leave on the employee's own days (owner, 16 Dec 2026: "mark his attendance with
 * late, early leave, consider the 10+- or what the HR manager set"). The marks are the day's own
 * `late_arrival` and `early_departure`, so the shift's grace decides them, not the screen.
 */
describe('My late arrivals and early departures (self-service)', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const audienceOf = (employmentId: string | undefined): AttendanceAudiencePort => ({
    ownEmployment: () => Promise.resolve(employmentId),
  });

  const callers = () => {
    const stores = inMemoryAttendanceStores();
    const employment = new FakeEmployment();
    const leave = new FakeLeave();
    const admin = harnessWithStores(TENANT_A, stores, ALL, { employment, leave });
    const as = (own: string): Harness =>
      harnessWithStores(TENANT_A, stores, ALL, { employment, leave, audience: audienceOf(own) });
    return { admin, as };
  };

  const punch = async (harness: Harness, kind: string, at: string, key: string) => {
    testClock.value = new Date(at);
    await send(harness, { commandName: 'attendance.record-own-punch', kind, clientKey: key });
  };

  it('marks my day late and left early by the minutes past the shift (08:00-17:00 Riyadh)', async () => {
    const { admin, as } = callers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);
      const theirs = await anAssignedEmployment(admin, configured);

      // Mine: in 08:25, out 16:40. Theirs: in 09:00 the same day, never seen by me.
      await punch(as(mine), 'clock_in', '2026-05-04T05:25:00Z', 'mine-in-late1');
      await punch(as(theirs), 'clock_in', '2026-05-04T06:00:00Z', 'their-in-late');
      await punch(as(mine), 'clock_out', '2026-05-04T13:40:00Z', 'mine-out-erly');

      const read = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
      });
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      const day = read.value.days.find((one) => one.attendanceDate === '2026-05-04');
      expect(day?.lateMinutes).toBe(25);
      expect(day?.earlyLeaveMinutes).toBe(20);
    });
  });

  it('leaves an on-time day unmarked', async () => {
    const { admin, as } = callers();

    await asTenant(TENANT_A, async () => {
      const configured = await aConfiguredSchedule(admin);
      const mine = await anAssignedEmployment(admin, configured);

      await punch(as(mine), 'clock_in', '2026-05-04T04:58:00Z', 'mine-in-ontm');
      await punch(as(mine), 'clock_out', '2026-05-04T14:02:00Z', 'mine-out-ont');

      const read = await ask<OwnAttendanceView>(as(mine), {
        queryName: 'attendance.my-attendance',
      });
      const day = read.ok
        ? read.value.days.find((one) => one.attendanceDate === '2026-05-04')
        : undefined;
      expect(day).toBeDefined();
      expect(day?.lateMinutes).toBeUndefined();
      expect(day?.earlyLeaveMinutes).toBeUndefined();
    });
  });
});

describe('withPunctuality', () => {
  const day = (attendanceDate: string): OwnDayView => ({
    attendanceDate,
    dayKind: 'work',
    state: 'calculated',
    expectedMinutes: 480,
    workedMinutes: 480,
    absenceMinutes: 0,
    leaveState: 'none',
    leaveMinutes: 0,
  });
  const exception = (kind: string, state: string, minutes: number, employmentId = 'me') => ({
    employmentId,
    attendanceDate: '2026-05-04',
    kind,
    state,
    minutes,
  });

  it('keeps open and resolved marks, and drops waived, superseded and other people', () => {
    const [marked] = withPunctuality(
      [day('2026-05-04')],
      [
        exception('late_arrival', 'open', 25),
        exception('early_departure', 'resolved', 20),
        exception('late_arrival', 'waived', 90),
        exception('early_departure', 'superseded', 90),
        exception('late_arrival', 'open', 120, 'someone-else'),
        exception('missing_clock_out', 'open', 0),
      ],
      'me',
    );
    expect(marked?.lateMinutes).toBe(25);
    expect(marked?.earlyLeaveMinutes).toBe(20);
  });

  it('marks nothing when HR waived the lateness', () => {
    const [marked] = withPunctuality(
      [day('2026-05-04')],
      [exception('late_arrival', 'waived', 25)],
      'me',
    );
    expect(marked).not.toHaveProperty('lateMinutes');
  });
});
