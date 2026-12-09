import { describe, expect, it } from 'vitest';

import { jordanCountryRules } from './country-rule-port.js';
import { overtimeBaseOf, overtimeLines } from './overtime.js';
import { DEFAULT_PROFILE } from './profile.js';

/** Approved overtime paid on its own lines (owner, 8 Dec 2026), priced by Labour Law Art. 59. */

const recurring = [
  { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', fullMonthAmountMinor: 600_000n },
  {
    componentCode: 'HOUSING',
    payrollTreatmentCode: 'jo.fixed_allowance',
    fullMonthAmountMinor: 120_000n,
  },
  {
    componentCode: 'FUEL',
    payrollTreatmentCode: 'jo.expense_reimbursement',
    fullMonthAmountMinor: 50_000n,
  },
];
const claim = (id: string, workDate: string, minutes: number, dayKind: string) => ({
  claimId: id,
  workDate,
  minutes,
  dayKind,
});

describe('overtime pricing', () => {
  it('prices from fixed pay that is pay for work, or the basic salary alone', () => {
    expect(overtimeBaseOf(recurring, 'fixed_pay')).toBe(720_000n);
    expect(overtimeBaseOf(recurring, 'basic')).toBe(600_000n);
  });

  it('pays working-day hours at 125% and rest-day or holiday hours at 150%, on separate lines', () => {
    const lines = overtimeLines(
      [
        claim('a', '2026-11-03', 120, 'working'),
        claim('b', '2026-11-06', 180, 'rest'),
        claim('c', '2026-11-20', 60, 'holiday'),
      ],
      recurring,
      'basic',
      '2026-11-30',
    );
    // 600 ÷ 30 ÷ 8 = 2.500 an hour.
    expect(lines.map((l) => [l.code, l.minutes, l.hourlyMinor, l.amountMinor])).toEqual([
      ['jo-overtime-125', 120, 2_500n, 6_250n], // 2 h × 2.500 × 1.25
      ['jo-overtime-150', 240, 2_500n, 15_000n], // 4 h × 2.500 × 1.5
    ]);
  });

  it('names the earliest day worked, so a claim from an earlier month can be flagged', () => {
    const [line] = overtimeLines(
      [claim('a', '2026-11-03', 60, 'working'), claim('b', '2026-10-28', 60, 'working')],
      recurring,
      'basic',
      '2026-11-30',
    );
    expect(line?.earliestWorkDate).toBe('2026-10-28');
  });

  it('rounds once, half up, to the fils', () => {
    // 720 ÷ 240 = 3 an hour; 7 minutes × 3 × 1.25 ÷ 60 = 0.4375 → 0.438
    const [line] = overtimeLines(
      [claim('a', '2026-11-03', 7, 'working')],
      recurring,
      'fixed_pay',
      '2026-11-30',
    );
    expect(line?.amountMinor).toBe(438n);
  });

  it('pays a day the calendar could not name at the working-day rate and marks it', () => {
    const [line] = overtimeLines(
      [claim('a', '2026-11-06', 60, 'unknown')],
      recurring,
      'basic',
      '2026-11-30',
    );
    expect(line?.code).toBe('jo-overtime-125');
    expect(line?.unconfirmedDates).toEqual(['2026-11-06']);
  });
});

describe('overtime through the Payroll port', () => {
  const port = jordanCountryRules({ profileFor: () => DEFAULT_PROFILE });
  const money = (amountMinor: bigint) => ({
    amountMinor,
    currencyCode: 'JOD',
    currencyExponent: 3,
  });
  const input = {
    countryCode: 'JO',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    currencyCode: 'JOD',
    currencyExponent: 3,
    snapshot: {
      employmentId: 'e-1',
      compensation: {
        currencies: [
          {
            currencyCode: 'JOD',
            recurring: [
              {
                componentCode: 'BASIC',
                payrollTreatmentCode: 'jo.basic',
                amount: money(1_000_000n),
                effectiveFrom: '2026-01-01',
              },
            ],
          },
        ],
      },
      leave: { overtime: [claim('a', '2026-11-03', 480, 'working')] },
    },
    earnings: [
      { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amount: money(1_000_000n) },
    ],
    deductions: [],
  };

  it('adds the overtime line, taxes it, and keeps it out of the Social Security wage', () => {
    const output = port.apply(input);
    const line = output?.earnings[0];
    // 1000 ÷ 240 = 4.167 an hour; 8 h × 1.25 = 41.667
    expect(line?.code).toBe('jo-overtime-125');
    expect(line?.amount.amountMinor).toBe(41_667n);
    expect(line?.statutory?.hourlyWageMinor).toBe('4167');
    const ssc = output?.deductions.find((d) => d.code === 'jo-ssc-employee');
    expect(ssc?.statutory?.contributionWageMinor).toBe('1000000');
  });

  it('adds nothing when there is no approved overtime', () => {
    const output = port.apply({ ...input, snapshot: { ...input.snapshot, leave: {} } });
    expect(output?.earnings).toEqual([]);
  });
});

describe('annual leave not taken, paid on leaving (Art. 63)', () => {
  it('pays the untaken days at full monthly pay ÷ 30 on its own line', () => {
    const port = jordanCountryRules({ profileFor: () => DEFAULT_PROFILE });
    const money = (amountMinor: bigint) => ({
      amountMinor,
      currencyCode: 'JOD',
      currencyExponent: 3,
    });
    const output = port.apply({
      countryCode: 'JO',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      currencyCode: 'JOD',
      currencyExponent: 3,
      snapshot: {
        employmentId: 'e-1',
        compensation: {
          currencies: [
            {
              currencyCode: 'JOD',
              recurring: [
                {
                  componentCode: 'BASIC',
                  payrollTreatmentCode: 'jo.basic',
                  amount: money(600_000n),
                  effectiveFrom: '2026-01-01',
                },
                {
                  componentCode: 'HOUSING',
                  payrollTreatmentCode: 'jo.fixed_allowance',
                  amount: money(120_000n),
                  effectiveFrom: '2026-01-01',
                },
              ],
            },
          ],
        },
        // 5.5 days left on 20 November.
        leave: { unusedOnLeaving: { endDate: '2026-11-20', minutes: 2_640, days: 5.5 } },
      },
      // The basic salary only: a group that prices overtime from basic still pays leave in full.
      overtimeBase: 'basic',
      earnings: [
        { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amount: money(400_000n) },
      ],
      deductions: [],
    });
    const line = output?.earnings.find((l) => l.code === 'jo-leave-payout');
    // 720 ÷ 30 = 24 a day × 5.5 = 132.000
    expect(line?.amount.amountMinor).toBe(132_000n);
    expect(line?.payrollTreatmentCode).toBe('jo.leave_encashment');
    expect(line?.statutory?.dailyWageMinor).toBe('24000');
  });
});
