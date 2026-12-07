import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  CONNECTION,
  TENANT_A,
  TENANT_B,
  openLeaveFixture,
  requireDatabaseInCi,
  type LeaveFixture,
} from './leave-database.fixture.js';
import { configuredTenant } from './leave-fixtures.js';
import { openAdvance } from '../domain/advance.js';
import { setPersonalDays } from '../domain/personal-days.js';
import { withYearlyDays } from '../domain/yearly-days.js';

/**
 * Yearly leave days and days opened ahead (7 Dec 2026), in PostgreSQL: the bands come back from
 * the rule, one person's own days keep one open row and stay in their company, and days opened
 * ahead stop counting after 31 December of the year they were opened.
 */

const describeIfDatabase = CONNECTION === undefined ? describe.skip : describe;

requireDatabaseInCi('Leave yearly days');

const ok = <T>(result: { ok: true; value: T } | { ok: false }): T => {
  if (!result.ok) throw new Error('refused');
  return result.value;
};

describeIfDatabase('Leave yearly days, in PostgreSQL', () => {
  let fixture: LeaveFixture;
  let employmentId: string;

  beforeAll(async () => {
    fixture = await openLeaveFixture('leave_fixture_role');
  });

  afterAll(async () => {
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
    employmentId = await fixture.seedEmployment(TENANT_A, '2021-01-01');
  });

  it('keeps the bands and carry-over on the rule', async () => {
    const policy = await fixture.asTenant(TENANT_A, async (transaction) => {
      const { leavePolicyId } = await configuredTenant(transaction, fixture.stores, TENANT_A);
      const found = await fixture.stores.policies.byId(transaction, leavePolicyId);
      const revised = ok(
        withYearlyDays(found!, {
          bands: [
            { fromYears: 5, minutes: 10080 },
            { fromYears: 0, minutes: 6720 },
          ],
          carryOver: { carryOverMethod: 'unlimited' },
        }),
      );

      await fixture.stores.policies.update(transaction, revised, found!.version);
      return fixture.stores.policies.byId(transaction, leavePolicyId);
    });

    expect(policy?.serviceBands).toEqual([
      { fromYears: 0, minutes: 6720 },
      { fromYears: 5, minutes: 10080 },
    ]);
    expect([policy?.accrualMethod, policy?.carryOverMethod]).toEqual(['service_band', 'unlimited']);
  });

  it('keeps one open row of a person’s own days, in their company only', async () => {
    const at = new Date('2026-12-07T10:00:00Z');
    const [current, other, make] = await fixture.asTenant(TENANT_A, async (transaction) => {
      const { leaveTypeId } = await configuredTenant(transaction, fixture.stores, TENANT_A);
      const make = (minutesPerYear: number) =>
        ok(
          setPersonalDays(
            {
              tenantId: TENANT_A,
              employmentId,
              leaveTypeId,
              minutesPerYear,
              note: 'Contract',
              setBy: 'user:hr',
            },
            at,
          ),
        );
      const first = make(9600);

      await fixture.stores.personalDays.insert(transaction, first);
      return [
        await fixture.stores.personalDays.current(transaction, employmentId, leaveTypeId),
        leaveTypeId,
        make,
      ] as const;
    });

    // A second open row for the same person and type is refused by the database.
    await expect(
      fixture.asTenant(TENANT_A, (transaction) =>
        fixture.stores.personalDays.insert(transaction, make(4800)),
      ),
    ).rejects.toThrow();

    expect(current?.minutesPerYear).toBe(9600);
    const seen = await fixture.asTenant(TENANT_B, (transaction) =>
      fixture.stores.personalDays.current(transaction, employmentId, other),
    );
    expect(seen).toBeUndefined();
  });

  it('stops counting days opened ahead after 31 December', async () => {
    const [live, ended] = await fixture.asTenant(TENANT_A, async (transaction) => {
      const { leaveTypeId } = await configuredTenant(transaction, fixture.stores, TENANT_A);
      const opened = ok(
        openAdvance(
          {
            tenantId: TENANT_A,
            employmentId,
            leaveTypeId,
            allowedMinutes: 960,
            note: 'Wedding',
            openedBy: 'user:hr',
          },
          new Date('2026-12-07T10:00:00Z'),
        ),
      );

      await fixture.stores.advances.insert(transaction, opened);
      return [
        await fixture.stores.advances.current(transaction, employmentId, leaveTypeId, '2026-12-31'),
        await fixture.stores.advances.open(transaction, '2027-01-01'),
      ] as const;
    });

    expect(live?.endsOn).toBe('2026-12-31');
    expect(ended).toHaveLength(0);
  });
});
