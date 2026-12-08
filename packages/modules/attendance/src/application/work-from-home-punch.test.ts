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
import { AttendancePermissions } from './attendance-permissions.js';
import type { OwnAttendanceView } from './self-service-views.js';

/**
 * On an approved day of work from home (owner, 8 Dec 2026), the employee clocks in from home: the
 * site check is passed by, and where the phone was is not kept. Any other day is checked as before.
 */
describe('Clocking in on a day of work from home', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const at = new Date('2026-05-04T05:00:00Z');
  const office = { latitude: 31.9539, longitude: 35.9106 };
  const acrossTown = { latitude: 31.99, longitude: 35.87, accuracyMetres: 10 };

  const world = () => {
    const stores = inMemoryAttendanceStores();
    const employment = new FakeEmployment();
    const leave = new FakeLeave();
    const admin = harnessWithStores(TENANT_A, stores, ALL, { employment, leave });
    const employee = (own: string): Harness =>
      harnessWithStores(
        TENANT_A,
        stores,
        [AttendancePermissions.eventRecordOwn, AttendancePermissions.readOwn],
        { employment, leave, audience: { ownEmployment: () => Promise.resolve(own) } },
      );
    return { admin, employee, stores, leave };
  };

  const punch = (harness: Harness, clientKey: string, location?: object) =>
    send(harness, {
      commandName: 'attendance.record-own-punch',
      kind: 'clock_in',
      clientKey,
      ...(location === undefined ? {} : { location }),
    });

  it('takes a punch from home on the approved day only, and keeps no location', async () => {
    const { admin, employee, stores, leave } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const added = await send(admin, {
        commandName: 'attendance.define-work-site',
        name: 'Head office',
        ...office,
      });
      expect(added.ok).toBe(true);
      testClock.value = at;

      expect(await punch(employee(mine), 'home-0001', acrossTown)).toMatchObject({
        ok: false,
        error: { reason: 'attendance.rejection.outside_work_site' },
      });

      leave.approveRemoteWork(mine, '2026-05-04');
      const view = await ask<OwnAttendanceView>(employee(mine), {
        queryName: 'attendance.my-attendance',
      });
      expect(view.ok && [view.value.locationRequired, view.value.workFromHomeToday]).toEqual([
        false,
        true,
      ]);

      expect((await punch(employee(mine), 'home-0002', acrossTown)).ok).toBe(true);
      expect((await punch(employee(mine), 'home-0003')).ok).toBe(true);
      expect(stores.events.rows).toHaveLength(2);
      for (const row of stores.events.rows) {
        expect([row.latitude, row.longitude, row.workSiteId]).toEqual([
          undefined,
          undefined,
          undefined,
        ]);
      }

      // Another job's approved day does not open the door.
      leave.approveRemoteWork('someone-else', '2026-05-05');
      testClock.value = new Date('2026-05-05T05:00:00Z');
      expect((await punch(employee(mine), 'home-0004', acrossTown)).ok).toBe(false);
    });
  });
});
