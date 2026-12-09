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
import type { OwnAttendanceView } from './self-service-views.js';
import type { AttendanceAudiencePort } from './attendance-audience-port.js';

/**
 * An employee's own attendance from the mobile app (`me/attendance`).
 *
 * Proved through the dispatcher, with the caller's employment coming only from the audience port:
 * nothing the app sends can name another employment, and a retry key can never hand back
 * somebody else's punch.
 */
describe('My missed punches (self-service)', () => {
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
});
