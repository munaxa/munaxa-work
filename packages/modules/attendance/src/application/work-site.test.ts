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
  TENANT_B,
  type Harness,
} from './attendance-test-harness.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceAudiencePort } from './attendance-audience-port.js';
import type { OwnAttendanceView } from './self-service-views.js';
import type { WorkSitesView, WorkSiteView } from './work-site.use-case.js';

/**
 * The clock-in area check, end to end through the dispatcher (ADR-0084): HR draws sites and sets
 * rules, and an employee's own punch outside the area, or without a location, is refused and
 * nothing is recorded.
 */
describe('Work sites and the clock-in check', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const at = new Date('2026-05-04T05:00:00Z');
  const office = { latitude: 31.9539, longitude: 35.9106 };
  const atTheOffice = { latitude: 31.9541, longitude: 35.9107, accuracyMetres: 15 };
  const acrossTown = { latitude: 31.99, longitude: 35.87, accuracyMetres: 10 };

  const audienceOf = (employmentId: string | undefined): AttendanceAudiencePort => ({
    ownEmployment: () => Promise.resolve(employmentId),
  });

  const world = (tenant = TENANT_A) => {
    const stores = inMemoryAttendanceStores();
    const employment = new FakeEmployment();
    const leave = new FakeLeave();
    const admin = harnessWithStores(tenant, stores, ALL, { employment, leave });
    const employee = (own: string): Harness =>
      harnessWithStores(
        tenant,
        stores,
        [AttendancePermissions.eventRecordOwn, AttendancePermissions.readOwn],
        { employment, leave, audience: audienceOf(own) },
      );
    return { admin, employee, stores };
  };

  const punch = (harness: Harness, clientKey: string, location?: object) =>
    send(harness, {
      commandName: 'attendance.record-own-punch',
      kind: 'clock_in',
      clientKey,
      ...(location === undefined ? {} : { location }),
    });

  const addSite = async (admin: Harness, name = 'Head office', place = office) => {
    const added = await send<WorkSiteView>(admin, {
      commandName: 'attendance.define-work-site',
      name,
      ...place,
    });
    if (!added.ok) throw new Error('site not added');
    return added.value;
  };

  it('with no site, clock-in works anywhere and without a location, as before', async () => {
    const { admin, employee, stores } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      testClock.value = at;

      expect((await punch(employee(mine), 'no-site-0001')).ok).toBe(true);
      // Not checked, so the rounded location is kept as before, and no site is named.
      expect((await punch(employee(mine), 'no-site-0002', atTheOffice)).ok).toBe(true);
      expect(stores.events.rows[1]).toMatchObject({ latitude: 31.9541, longitude: 35.9107 });
      expect(stores.events.rows[1]?.workSiteId).toBeUndefined();
      const view = await ask<OwnAttendanceView>(employee(mine), {
        queryName: 'attendance.my-attendance',
      });
      expect(view.ok && view.value.locationRequired).toBe(false);
      expect(stores.events.rows).toHaveLength(2);
    });
  });

  it('once a site exists, refuses no location and outside, accepts inside', async () => {
    const { admin, employee, stores } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const site = await addSite(admin);
      testClock.value = at;

      expect(site).toMatchObject({ name: 'Head office', radiusMetres: 150, active: true });

      expect(await punch(employee(mine), 'nowhere-0001')).toMatchObject({
        ok: false,
        error: { kind: 'rejected', reason: 'attendance.rejection.location_required' },
      });
      expect(await punch(employee(mine), 'outside-0001', acrossTown)).toMatchObject({
        ok: false,
        error: { kind: 'rejected', reason: 'attendance.rejection.outside_work_site' },
      });
      expect(stores.events.rows).toHaveLength(0);

      expect((await punch(employee(mine), 'inside-0001', atTheOffice)).ok).toBe(true);
      expect(stores.events.rows).toHaveLength(1);
      // Owner decision 2 Dec 2026: a checked punch keeps which site it was, and no coordinates.
      expect(stores.events.rows[0]).toMatchObject({ workSiteId: site.id });
      expect(stores.events.rows[0]?.latitude).toBeUndefined();
      expect(stores.events.rows[0]?.longitude).toBeUndefined();
      expect(stores.events.rows[0]?.locationAccuracyMetres).toBeUndefined();

      const view = await ask<OwnAttendanceView>(employee(mine), {
        queryName: 'attendance.my-attendance',
      });
      expect(view.ok && view.value.locationRequired).toBe(true);
      // The employee is never told where the site is.
      expect(JSON.stringify(view.ok && view.value)).not.toContain('31.9539');
    });
  });

  it('a remote person is not checked; "any" puts them back under the check', async () => {
    const { admin, employee } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      await addSite(admin);
      testClock.value = at;

      const remote = await send(admin, {
        commandName: 'attendance.set-site-rule',
        employmentId: mine,
        choice: 'remote',
      });
      expect(remote).toMatchObject({ ok: true, value: { choice: 'remote' } });
      expect((await punch(employee(mine), 'remote-0001')).ok).toBe(true);

      await send(admin, {
        commandName: 'attendance.set-site-rule',
        employmentId: mine,
        choice: 'any',
      });
      expect((await punch(employee(mine), 'remote-0002')).ok).toBe(false);
    });
  });

  it('a person held to one site is refused at another', async () => {
    const { admin, employee } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const head = await addSite(admin);
      await addSite(admin, 'Warehouse', { latitude: 31.99, longitude: 35.87 });
      testClock.value = at;

      await send(admin, {
        commandName: 'attendance.set-site-rule',
        employmentId: mine,
        choice: 'site',
        siteId: head.id,
      });

      expect((await punch(employee(mine), 'held-0001', acrossTown)).ok).toBe(false);
      expect((await punch(employee(mine), 'held-0002', atTheOffice)).ok).toBe(true);

      const list = await ask<WorkSitesView>(admin, { queryName: 'attendance.list-work-sites' });
      expect(list.ok && list.value.rules).toEqual([
        expect.objectContaining({ employmentId: mine, mode: 'site', siteId: head.id }),
      ]);
    });
  });

  it('switching the only site off, or removing it, stops the check', async () => {
    const { admin, employee } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const site = await addSite(admin);
      testClock.value = at;

      const off = await send<WorkSiteView>(admin, {
        commandName: 'attendance.change-work-site',
        siteId: site.id,
        expectedVersion: site.version,
        name: site.name,
        latitude: site.latitude,
        longitude: site.longitude,
        radiusMetres: 300,
        active: false,
      });
      expect(off).toMatchObject({
        ok: true,
        value: { active: false, radiusMetres: 300, version: 2 },
      });
      expect((await punch(employee(mine), 'off-0001')).ok).toBe(true);

      const stale = await send(admin, {
        commandName: 'attendance.remove-work-site',
        siteId: site.id,
        expectedVersion: 1,
      });
      expect(stale).toMatchObject({ ok: false, error: { kind: 'conflict' } });

      const removed = await send(admin, {
        commandName: 'attendance.remove-work-site',
        siteId: site.id,
        expectedVersion: 2,
      });
      expect(removed.ok).toBe(true);
      const list = await ask<WorkSitesView>(admin, { queryName: 'attendance.list-work-sites' });
      expect(list.ok && list.value).toMatchObject({ checking: false, sites: [] });
    });
  });

  it('removing a site removes the rules that named it', async () => {
    const { admin } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const site = await addSite(admin);

      await send(admin, {
        commandName: 'attendance.set-site-rule',
        employmentId: mine,
        choice: 'site',
        siteId: site.id,
      });
      await send(admin, {
        commandName: 'attendance.remove-work-site',
        siteId: site.id,
        expectedVersion: site.version,
      });
      const list = await ask<WorkSitesView>(admin, { queryName: 'attendance.list-work-sites' });
      expect(list.ok && list.value.rules).toEqual([]);
    });
  });

  it('refuses a rule for an unknown employment or site, and an invalid choice', async () => {
    const { admin } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));

      expect(
        await send(admin, {
          commandName: 'attendance.set-site-rule',
          employmentId: '0190e3a0-0000-7000-8000-000000000000',
          choice: 'remote',
        }),
      ).toMatchObject({ ok: false, error: { kind: 'not_found' } });
      expect(
        await send(admin, {
          commandName: 'attendance.set-site-rule',
          employmentId: mine,
          choice: 'site',
          siteId: '0190e3a0-0000-7000-8000-000000000000',
        }),
      ).toMatchObject({ ok: false, error: { kind: 'not_found' } });
      expect(
        await send(admin, {
          commandName: 'attendance.set-site-rule',
          employmentId: mine,
          choice: 'site',
        }),
      ).toMatchObject({ ok: false });
      expect(
        await send(admin, {
          commandName: 'attendance.set-site-rule',
          employmentId: mine,
          choice: 'x',
        }),
      ).toMatchObject({ ok: false });
    });
  });

  it('an HR person cannot set their own rule, e.g. mark themselves remote', async () => {
    const stores = inMemoryAttendanceStores();
    const employment = new FakeEmployment();
    const leave = new FakeLeave();
    const admin = harnessWithStores(TENANT_A, stores, ALL, { employment, leave });

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const me = harnessWithStores(TENANT_A, stores, ALL, {
        employment,
        leave,
        audience: audienceOf(mine),
      });

      expect(
        await send(me, {
          commandName: 'attendance.set-site-rule',
          employmentId: mine,
          choice: 'remote',
        }),
      ).toMatchObject({
        ok: false,
        error: { kind: 'rejected', reason: 'attendance.rejection.site_rule_for_yourself' },
      });
      // Another HR person may.
      expect(
        (
          await send(admin, {
            commandName: 'attendance.set-site-rule',
            employmentId: mine,
            choice: 'remote',
          })
        ).ok,
      ).toBe(true);
    });
  });

  it('an employee cannot read or change sites or rules', async () => {
    const { admin, employee } = world();

    await asTenant(TENANT_A, async () => {
      const mine = await anAssignedEmployment(admin, await aConfiguredSchedule(admin));
      const me = employee(mine);

      expect(await ask(me, { queryName: 'attendance.list-work-sites' })).toMatchObject({
        ok: false,
        error: { kind: 'forbidden' },
      });
      expect(
        await send(me, { commandName: 'attendance.define-work-site', name: 'Home', ...acrossTown }),
      ).toMatchObject({ ok: false, error: { kind: 'forbidden' } });
      expect(
        await send(me, {
          commandName: 'attendance.set-site-rule',
          employmentId: mine,
          choice: 'remote',
        }),
      ).toMatchObject({ ok: false, error: { kind: 'forbidden' } });
    });
  });

  it('one company’s sites never check another company’s people', async () => {
    const stores = inMemoryAttendanceStores();
    const employment = new FakeEmployment();
    const leave = new FakeLeave();
    const adminA = harnessWithStores(TENANT_A, stores, ALL, { employment, leave });
    const adminB = harnessWithStores(TENANT_B, stores, ALL, { employment, leave });

    await asTenant(TENANT_A, () => addSite(adminA));
    await asTenant(TENANT_B, async () => {
      const theirs = await anAssignedEmployment(adminB, await aConfiguredSchedule(adminB));
      const them = harnessWithStores(TENANT_B, stores, ALL, {
        employment,
        leave,
        audience: audienceOf(theirs),
      });
      testClock.value = at;

      expect((await punch(them, 'other-tenant-0001')).ok).toBe(true);
      const list = await ask<WorkSitesView>(adminB, { queryName: 'attendance.list-work-sites' });
      expect(list.ok && list.value.sites).toEqual([]);
    });
  });
});
