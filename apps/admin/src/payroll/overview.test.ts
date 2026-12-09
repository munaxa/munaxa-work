import { describe, expect, it } from 'vitest';

import { chosenDate, percentOf, weekEnding } from '../attendance/overview';
import { chosenPeriod, formatMinor, moneyOf, neighbours, runOf, stepsOf } from './overview';
import { aPeriod, aResult, aRun, aReversedRun } from './payroll.fixture';

describe('the payroll Overview arithmetic', () => {
  it('writes minor units the way the currency does, never through a float', () => {
    expect(formatMinor(27_829_500n, 3)).toBe('27,829.500');
    expect(formatMinor(5n, 3)).toBe('0.005');
    expect(formatMinor(-1_234_567n, 2)).toBe('-12,345.67');
    expect(formatMinor(9_007_199_254_740_993_000n, 3)).toBe('9,007,199,254,740,993.000');
  });

  it('adds a run up per currency and never across currencies', () => {
    const usd = { ...aResult(), currencyCode: 'USD' };
    const totals = moneyOf([
      { result: aResult(), deductions: [] },
      { result: aResult(), deductions: [] },
      { result: usd, deductions: [] },
    ]);

    expect(totals.map((m) => m.currencyCode)).toEqual(['JOD', 'USD']);
    expect(totals[0]?.net).toBe(2n * BigInt(aResult().net.amountMinor));
    expect(totals[1]?.net).toBe(BigInt(aResult().net.amountMinor));
  });

  it("takes a period's live run, never a reversed one", () => {
    const reversed = { ...aReversedRun(), runSequence: 99 };
    expect(runOf([aRun(), reversed], aPeriod().payrollPeriodId)?.runSequence).toBe(14);
  });

  it('opens on the newest period with a run, and steps between periods', () => {
    const older = { ...aPeriod(), payrollPeriodId: 'p-old', periodStart: '2026-07-01' };
    const newer = { ...aPeriod(), payrollPeriodId: 'p-new', periodStart: '2026-09-01' };
    const periods = [older, aPeriod(), newer];

    expect(chosenPeriod(periods, [aRun()], undefined)?.payrollPeriodId).toBe(
      aPeriod().payrollPeriodId,
    );
    expect(chosenPeriod(periods, [aRun()], 'p-old')?.payrollPeriodId).toBe('p-old');
    expect(neighbours(periods, aPeriod()).before?.payrollPeriodId).toBe('p-old');
    expect(neighbours(periods, aPeriod()).after?.payrollPeriodId).toBe('p-new');
  });

  it("places a run on the month's steps from its own status", () => {
    expect(stepsOf(undefined).calculate).toBe('now');
    expect(stepsOf(aRun()).fix).toBe('now');
    expect(stepsOf({ ...aRun(), exceptionCount: 0 }).approve).toBe('now');
    expect(stepsOf({ ...aRun(), status: 'approved' }).finalize).toBe('now');
    expect(stepsOf({ ...aRun(), status: 'finalized' }).bank).toBe('now');
    expect(stepsOf({ ...aRun(), status: 'stale' }).calculate).toBe('now');
  });
});

describe('the attendance Overview arithmetic', () => {
  it('never shows a day after today, nor a malformed one', () => {
    expect(chosenDate('2026-12-01', '2026-12-09')).toBe('2026-12-01');
    expect(chosenDate('2026-12-10', '2026-12-09')).toBe('2026-12-09');
    expect(chosenDate('2026-02-30', '2026-12-09')).toBe('2026-12-09');
    expect(chosenDate('yesterday', '2026-12-09')).toBe('2026-12-09');
  });

  it('reads the seven days ending on the chosen one, and a day nobody was expected has no share', () => {
    expect(weekEnding('2026-12-02')).toEqual([
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(percentOf(41, 48)).toBe(85);
    expect(percentOf(0, 0)).toBeUndefined();
  });
});
