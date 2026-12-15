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

/**
 * "At work since" on the employee's own screen (owner test, 15 Dec 2026): a clock-in forgotten on
 * Monday made the app offer "Clock out" on Tuesday and count 31 h 18 min. Only a clock-in that the
 * next clock-out would still close is open: today's, or yesterday's through midnight.
 */
describe('My attendance: the clock-in still open', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const setUp = () => {
    const stores = inMemoryAttendanceStores();
    const employment = new FakeEmployment();
    const leave = new FakeLeave();
    const admin = harnessWithStores(TENANT_A, stores, ALL, { employment, leave });
    const as = (own: string): Harness =>
      harnessWithStores(TENANT_A, stores, ALL, {
        employment,
        leave,
        audience: { ownEmployment: () => Promise.resolve(own) },
      });
    return { admin, as };
  };

  const punch = (harness: Harness, kind: string, at: string, clientKey: string) => {
    testClock.value = new Date(at);
    return send(harness, { commandName: 'attendance.record-own-punch', kind, clientKey });
  };

  const read = async (harness: Harness, at: string): Promise<OwnAttendanceView> => {
    testClock.value = new Date(at);
    const view = await ask<OwnAttendanceView>(harness, { queryName: 'attendance.my-attendance' });

    if (!view.ok) throw new Error(`read failed: ${view.error.kind}`);
    return view.value;
  };

  it('a clock-in forgotten yesterday is not open today, and today’s own clock-in is', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const me = as(mine);

      // Monday 08:41 in Riyadh, never clocked out.
      await punch(me, 'clock_in', '2026-05-04T05:41:00Z', 'mon-in-00001');

      const tuesday = await read(me, '2026-05-05T13:59:00Z');
      expect(tuesday.today).toBe('2026-05-05');
      expect(tuesday.openSince).toBeUndefined();
      expect(tuesday.openDate).toBeUndefined();

      await punch(me, 'clock_in', '2026-05-05T14:00:00Z', 'tue-in-00001');

      const after = await read(me, '2026-05-05T14:03:00Z');
      expect(after.openSince).toEqual(new Date('2026-05-05T14:00:00Z'));
      expect(after.openDate).toBe('2026-05-05');
    });
  });

  it('work through midnight stays open the morning after, within the longest interval', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const me = as(mine);

      // Monday 21:00 in Riyadh; read at Tuesday 04:00, seven hours on.
      await punch(me, 'clock_in', '2026-05-04T18:00:00Z', 'night-in-0001');

      const morning = await read(me, '2026-05-05T01:00:00Z');
      expect(morning.today).toBe('2026-05-05');
      expect(morning.openSince).toEqual(new Date('2026-05-04T18:00:00Z'));
      expect(morning.openDate).toBe('2026-05-04');

      // Sixteen hours is the default longest interval: past it, the clock-in is a missed clock-out.
      const evening = await read(me, '2026-05-05T10:30:00Z');
      expect(evening.openSince).toBeUndefined();
    });
  });

  it('nothing is open after a clock-out', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const me = as(mine);

      await punch(me, 'clock_in', '2026-05-04T05:00:00Z', 'day-in-00001');
      await punch(me, 'clock_out', '2026-05-04T13:00:00Z', 'day-out-0001');

      const view = await read(me, '2026-05-04T14:00:00Z');
      expect(view.openSince).toBeUndefined();
    });
  });
});
