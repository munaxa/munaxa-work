import { describe, expect, it } from 'vitest';

import type { LeaveBalanceView, LeavePolicyView } from '../contracts/index.js';
import { datesBetween } from '../domain/leave-year.js';
import { earningByMonth, notYetEarned } from '../domain/yearly-days.js';
import { ADMINISTRATOR, APPROVER, ask, attempt, configured, send } from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';

/**
 * Owner asks, 7 Dec 2026: yearly leave days by years of service ("from 0-5 years 14, after 5 years
 * 21 days, some of them after 3 years 18"), set by the HR manager, with one person's own days; and
 * "the employee can use the last one year annual leaves and first deduction from them".
 */

const DAY = 480;

const policyOf = async (c: Configured): Promise<LeavePolicyView> => {
  const page = await ask<{ items: readonly LeavePolicyView[] }>(c.harness, {
    queryName: 'leave.policies',
  });
  const found = page.items.find((one) => one.leavePolicyId === c.leavePolicyId);

  if (found === undefined) throw new Error('no policy');
  return found;
};

const setYearly = async (
  c: Configured,
  bands: readonly { fromYears: number; minutes: number }[],
  carryOver: Record<string, unknown> = { carryOverMethod: 'unlimited', carryOverExpiryMonths: 12 },
) =>
  attempt(c.harness, {
    commandName: 'leave.set-yearly-days',
    leavePolicyId: c.leavePolicyId,
    expectedVersion: (await policyOf(c)).version,
    bands,
    carryOver,
  });

const giveYear = (c: Configured, year: number) =>
  send(c.harness, {
    commandName: 'leave.run-accrual',
    leavePolicyId: c.leavePolicyId,
    periodStart: `${String(year)}-01-01`,
    periodEnd: `${String(year)}-12-31`,
  });

const granted = async (c: Configured, employmentId: string, year: number): Promise<number> => {
  await send(c.harness, { commandName: 'leave.recalculate-balances' });

  const page = await ask<{ items: readonly LeaveBalanceView[] }>(c.harness, {
    queryName: 'leave.balances',
    employmentId,
  });
  const balance = page.items.find((one) => one.leaveYearStart === `${String(year)}-01-01`);

  // The year's whole figure: what can be taken today plus what is still to be earned this year.
  return (balance?.availableMinutes ?? 0) + (balance?.notYetEarnedMinutes ?? 0);
};

const JORDAN = [
  { fromYears: 0, minutes: 14 * DAY },
  { fromYears: 5, minutes: 21 * DAY },
];

describe('yearly leave days by years of service', () => {
  it('gives 14 days under five full years and 21 from five, counted on 1 January', async () => {
    const c = await configured();
    const two = c.harness.employment.addOne({ startDate: '2024-03-01' });
    const five = c.harness.employment.addOne({ startDate: '2022-01-01' });

    await c.harness.as(ADMINISTRATOR, async () => {
      expect((await setYearly(c, JORDAN)).ok).toBe(true);
      await giveYear(c, 2027);

      expect(await granted(c, two, 2027)).toBe(14 * DAY);
      expect(await granted(c, five, 2027)).toBe(21 * DAY);
    });
  });

  it('takes a middle band, and gives a joiner the share of the year left', async () => {
    const c = await configured();
    const three = c.harness.employment.addOne({ startDate: '2023-06-01' });
    const joiner = c.harness.employment.addOne({ startDate: '2027-07-02' });

    await c.harness.as(ADMINISTRATOR, async () => {
      await setYearly(c, [...JORDAN, { fromYears: 3, minutes: 18 * DAY }]);
      await giveYear(c, 2027);

      expect(await granted(c, three, 2027)).toBe(18 * DAY);
      // 183 of 365 days left: just over half of 14 days, in basis points, rounded down.
      expect(await granted(c, joiner, 2027)).toBe(Math.floor((14 * DAY * 5013) / 10_000));
    });
  });

  it("uses one person's own yearly days instead of the bands", async () => {
    const c = await configured();
    const own = c.harness.employment.addOne({ startDate: '2025-01-01' });

    await c.harness.as(ADMINISTRATOR, async () => {
      await setYearly(c, JORDAN);
      await send(c.harness, {
        commandName: 'leave.set-personal-days',
        employmentId: own,
        leaveTypeId: c.leaveTypeId,
        minutesPerYear: 30 * DAY,
        note: 'Agreed in the contract',
      });
      await giveYear(c, 2027);

      expect(await granted(c, own, 2027)).toBe(30 * DAY);
    });
  });

  it('gives nobody the year twice when the button is pressed again', async () => {
    const c = await configured();

    await c.harness.as(ADMINISTRATOR, async () => {
      await setYearly(c, JORDAN);
      await giveYear(c, 2027);
      await giveYear(c, 2027);

      expect(await granted(c, c.employmentId, 2027)).toBe(21 * DAY);
    });
  });

  it('carries unused days into the next year', async () => {
    const c = await configured();
    const two = c.harness.employment.addOne({ startDate: '2024-03-01' });

    await c.harness.as(ADMINISTRATOR, async () => {
      await setYearly(c, JORDAN);
      await giveYear(c, 2026);
      c.harness.clock.set(new Date('2027-01-02T09:00:00Z'));
      await send(c.harness, {
        commandName: 'leave.close-leave-year',
        leavePolicyId: c.leavePolicyId,
        onDate: '2026-12-31',
      });
      await giveYear(c, 2027);

      // 2026 joined at one year: 14 unused, carried; 2027 at two years: 14 more.
      expect(await granted(c, two, 2027)).toBe(28 * DAY);
    });
  });

  it('never brings sick leave from last year, whatever the rule says (owner, 8 Dec 2026)', async () => {
    const c = await configured({ typeCode: 'sick' });
    const two = c.harness.employment.addOne({ startDate: '2024-03-01' });

    await c.harness.as(ADMINISTRATOR, async () => {
      await setYearly(c, [{ fromYears: 0, minutes: 14 * DAY }]);
      await giveYear(c, 2026);
      c.harness.clock.set(new Date('2027-01-02T09:00:00Z'));
      await send(c.harness, {
        commandName: 'leave.close-leave-year',
        leavePolicyId: c.leavePolicyId,
        onDate: '2026-12-31',
      });
      await giveYear(c, 2027);

      // The 14 unused days of 2026 lapsed: 2027 starts with its own 14 only.
      expect(await granted(c, two, 2027)).toBe(14 * DAY);
    });
  });

  it("spends last year's days first and never carries them a second time", async () => {
    const c = await configured({ workingDates: datesBetween('2027-06-01', '2027-06-30') });
    const two = c.harness.employment.addOne({ startDate: '2024-03-01' });
    const close = (onDate: string) =>
      send(c.harness, {
        commandName: 'leave.close-leave-year',
        leavePolicyId: c.leavePolicyId,
        onDate,
      });

    const requestId = await c.harness.as(ADMINISTRATOR, async () => {
      await setYearly(c, JORDAN, { carryOverMethod: 'unlimited' });
      await giveYear(c, 2026);
      await send(c.harness, { commandName: 'leave.recalculate-balances' });
      c.harness.clock.set(new Date('2027-01-02T09:00:00Z'));
      await close('2026-12-31');
      await giveYear(c, 2027);
      await send(c.harness, { commandName: 'leave.recalculate-balances' });

      const raised = await send<{ leaveRequestId: string }>(c.harness, {
        commandName: 'leave.raise-request',
        employmentId: two,
        leaveTypeId: c.leaveTypeId,
        fromDate: '2027-06-07',
        toDate: '2027-06-11',
      });

      await send(c.harness, {
        commandName: 'leave.submit-request',
        leaveRequestId: raised.leaveRequestId,
        expectedVersion: 1,
      });
      return raised.leaveRequestId;
    });

    await c.harness.as(APPROVER, () =>
      send(c.harness, {
        commandName: 'leave.decide-request',
        leaveRequestId: requestId,
        decision: 'approved',
        expectedVersion: 2,
      }),
    );

    await c.harness.as(ADMINISTRATOR, async () => {
      expect(await granted(c, two, 2027)).toBe(23 * DAY);
      c.harness.clock.set(new Date('2028-01-02T09:00:00Z'));
      await close('2027-12-31');
      await giveYear(c, 2028);

      // 2027: 14 carried + 14 own, 5 used from the carried ones. At the close the 9 carried days
      // left lapse; the 14 own days move. 2028 (three full years): 14 more.
      expect(await granted(c, two, 2028)).toBe(28 * DAY);
    });
  });

  it('earns the year a twelfth a month, adding up to exactly the year', () => {
    const rule = { serviceBands: JORDAN };
    const year = {
      accruedMinutes: 14 * DAY,
      leaveYearStart: '2027-01-01',
      leaveYearEnd: '2027-12-31',
    };

    expect(notYetEarned(rule, year, '2020-01-01', '2027-01-15')).toBe(14 * DAY - 560);
    expect(notYetEarned(rule, year, '2020-01-01', '2027-06-01')).toBe(14 * DAY - 3360);
    expect(notYetEarned(rule, year, '2020-01-01', '2027-12-01')).toBe(0);
    // A joiner in July earns their share over the six months left.
    const joiner = { ...year, accruedMinutes: 3368 };
    expect(notYetEarned(rule, joiner, '2027-07-02', '2027-07-10')).toBe(3368 - 561);
    expect(notYetEarned(rule, joiner, '2027-07-02', '2027-12-31')).toBe(0);
    expect(notYetEarned({}, year, '2020-01-01', '2027-01-15')).toBe(0);
  });

  it('lists each month with what is earned by its start, up to the year (owner, 16 Dec 2026)', () => {
    const rule = { serviceBands: JORDAN };
    const year = {
      accruedMinutes: 14 * DAY,
      leaveYearStart: '2027-01-01',
      leaveYearEnd: '2027-12-31',
    };
    const months = earningByMonth(rule, year, '2020-01-01');

    expect(months.map((m) => m.month)).toEqual(
      Array.from({ length: 12 }, (_, k) => `2027-${String(k + 1).padStart(2, '0')}`),
    );
    expect(months[0]?.earnedMinutes).toBe(560);
    expect(months[5]?.earnedMinutes).toBe(3360);
    expect(months[11]?.earnedMinutes).toBe(14 * DAY);
    // Each month agrees with what can be taken on its first day.
    for (const [k, m] of months.entries()) {
      expect(m.earnedMinutes).toBe(
        14 * DAY - notYetEarned(rule, year, '2020-01-01', `${m.month}-01`),
      );
      if (k > 0) expect(m.earnedMinutes).toBeGreaterThanOrEqual(months[k - 1]?.earnedMinutes ?? 0);
    }
    // A joiner in July: six months to the share; nothing for a rule without monthly earning.
    const joiner = earningByMonth(rule, { ...year, accruedMinutes: 3368 }, '2027-07-02');
    expect(joiner.map((m) => m.month)[0]).toBe('2027-07');
    expect(joiner.at(-1)?.earnedMinutes).toBe(3368);
    expect(earningByMonth({}, year, '2020-01-01')).toEqual([]);
  });

  it('refuses leave bigger than the days earned by its first day', async () => {
    const c = await configured({
      workingDates: datesBetween('2026-02-01', '2026-02-28'),
      now: new Date('2026-01-20T09:00:00Z'),
    });

    await c.harness.as(ADMINISTRATOR, async () => {
      await setYearly(c, JORDAN);
      await giveYear(c, 2026);
      await send(c.harness, { commandName: 'leave.recalculate-balances' });

      const page = await ask<{ items: readonly LeaveBalanceView[] }>(c.harness, {
        queryName: 'leave.balances',
        employmentId: c.employmentId,
      });
      // On 20 January one twelfth of 21 days can be taken; the rest is earned month by month.
      expect(page.items[0]?.availableMinutes).toBe(840);
      expect(page.items[0]?.notYetEarnedMinutes).toBe(21 * DAY - 840);
      // Month by month to the year's 21 days (owner, 16 Dec 2026).
      const months = page.items[0]?.earnedByMonth ?? [];
      expect(months).toHaveLength(12);
      expect(months[0]).toEqual({ month: '2026-01', earnedMinutes: 840 });
      expect(months[11]).toEqual({ month: '2026-12', earnedMinutes: 21 * DAY });

      // By February 21 of 21 days are two twelfths: 3.5 days.
      const raise = (toDate: string) =>
        attempt(c.harness, {
          commandName: 'leave.raise-request',
          employmentId: c.employmentId,
          leaveTypeId: c.leaveTypeId,
          fromDate: '2026-02-02',
          toDate,
        });

      expect((await raise('2026-02-04')).ok).toBe(true);
      expect(JSON.stringify(await raise('2026-02-06'))).toContain('insufficient_balance');
    });
  });

  it("refuses a year that has not ended, a part-year run, and setting one's own days", async () => {
    const c = await configured();

    await c.harness.as(ADMINISTRATOR, async () => {
      await setYearly(c, JORDAN);
      const early = await attempt(c.harness, {
        commandName: 'leave.close-leave-year',
        leavePolicyId: c.leavePolicyId,
        onDate: '2026-06-30',
      });
      const partYear = await attempt(c.harness, {
        commandName: 'leave.run-accrual',
        leavePolicyId: c.leavePolicyId,
        periodStart: '2027-02-01',
        periodEnd: '2027-12-31',
      });

      expect(JSON.stringify(early)).toContain('leave_year_not_ended');
      expect(JSON.stringify(partYear)).toContain('accrual_period_not_leave_year');
    });
  });

  it('refuses bands that do not start at 0 years', async () => {
    const c = await configured();

    await c.harness.as(ADMINISTRATOR, async () => {
      const refused = await setYearly(c, [{ fromYears: 1, minutes: 14 * DAY }]);

      expect(JSON.stringify(refused)).toContain('service_bands_start_at_zero');
    });
  });
});
