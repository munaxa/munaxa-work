import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  CONNECTION,
  TENANT_A,
  TENANT_B,
  openLeaveFixture,
  requireDatabaseInCi,
  type LeaveFixture,
} from './leave-database.fixture.js';

/**
 * Each flow's step time limit (13 Dec 2026), in PostgreSQL: one live row per flow, changed in
 * place, removed by soft delete, and never seen from another company.
 */

const describeIfDatabase = CONNECTION === undefined ? describe.skip : describe;

requireDatabaseInCi('Leave step time limits');

const FLOW = '01920000-0000-7000-8000-00000000f10a';

describeIfDatabase('Leave step time limits, in PostgreSQL', () => {
  let fixture: LeaveFixture;

  beforeAll(async () => {
    fixture = await openLeaveFixture('leave_fixture_role');
  });

  afterAll(async () => {
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
  });

  it('sets, changes and removes one flow’s limit inside its own company', async () => {
    const put = (hours: number) =>
      fixture.asTenant(TENANT_A, (transaction) =>
        fixture.stores.stepTimeLimits.put(transaction, {
          tenantId: TENANT_A,
          subjectKind: 'leave_type',
          subjectId: FLOW,
          hours,
        }),
      );
    const read = (tenant: string) =>
      fixture.asTenant(tenant, (transaction) => fixture.stores.stepTimeLimits.all(transaction));

    await put(48);
    await put(24);
    expect((await read(TENANT_A)).map((one) => [one.subjectId, one.hours])).toEqual([[FLOW, 24]]);
    expect(await read(TENANT_B)).toEqual([]);

    await fixture.asTenant(TENANT_A, (transaction) =>
      fixture.stores.stepTimeLimits.clear(transaction, 'leave_type', FLOW),
    );
    expect(await read(TENANT_A)).toEqual([]);
    await put(12);
    expect((await read(TENANT_A)).map((one) => one.hours)).toEqual([12]);
  });
});
