import { describe, expect, it } from 'vitest';

import { jordanCountryRules } from './country-rule-port.js';
import { article32Line, endOfServiceTax } from './end-of-service.js';
import { DEFAULT_PROFILE, type JordanEmployeeProfile } from './profile.js';

/** End-of-service pay (Labour Law Art. 32) and its tax (Income Tax Law Art. 4(a)(13)). */

const outside: JordanEmployeeProfile = {
  ...DEFAULT_PROFILE,
  ssc: { category: 'outside_ssc_other' },
};
const recurring = [
  { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', fullMonthAmountMinor: 600_000n },
  {
    componentCode: 'HOUSING',
    payrollTreatmentCode: 'jo.fixed_allowance',
    fullMonthAmountMinor: 130_000n,
  },
];
const june = { periodStart: '2026-06-01', periodEnd: '2026-06-30' };
interface Line {
  readonly code: string;
  readonly amount: { readonly amountMinor: bigint };
  readonly statutory?: { readonly warnings: readonly string[]; readonly liabilityKind?: string };
}
const pick = (lines: readonly Line[] | undefined, code: string): Line => {
  const line = lines?.find((l) => l.code === code);
  if (line === undefined) throw new Error(`no ${code} line`);
  return line;
};
const money = (amountMinor: bigint) => ({ amountMinor, currencyCode: 'JOD', currencyExponent: 3 });

describe('end-of-service pay, Article 32', () => {
  it('pays one month of the last fixed wage a year of service, pro rata by days', () => {
    // 2024 (366) + 2025 (365) + 1 Jan to 30 Jun 2026 (181) = 912 days; 730 × 912 ÷ 365 = 1,824.000
    const line = article32Line(
      outside,
      { startDate: '2024-01-01', endDate: '2026-06-30' },
      june,
      recurring,
    );
    expect([line?.serviceDays, line?.monthlyBaseMinor, line?.amountMinor]).toEqual([
      912,
      730_000n,
      1_824_000n,
    ]);
  });

  it('pays nothing for a person under Social Security, or whose job does not end this period', () => {
    const ending = { startDate: '2024-01-01', endDate: '2026-06-30' };
    expect(article32Line(DEFAULT_PROFILE, ending, june, recurring)).toBeUndefined();
    expect(article32Line(outside, { startDate: '2024-01-01' }, june, recurring)).toBeUndefined();
    expect(
      article32Line(outside, { startDate: '2024-01-01', endDate: '2026-07-01' }, june, recurring),
    ).toBeUndefined();
  });
});

describe('tax on end-of-service pay', () => {
  it('exempts the first 15,000 for service from 2015 and takes 9% of the rest', () => {
    const tax = endOfServiceTax(
      20_000_000n,
      { startDate: '2016-01-01', endDate: '2026-06-30' },
      '2026-06-30',
    );
    expect([tax?.taxableMinor, tax?.taxMinor]).toEqual([5_000_000n, 450_000n]);
  });

  it('shares the pay by days of service and half-exempts the 2010 to 2014 part', () => {
    // 2012-2014 = 1,096 days, 2015-2016 = 731 days; 18,270 × 1,096 ÷ 1,827 = 10,960 half exempt.
    const tax = endOfServiceTax(
      18_270_000n,
      { startDate: '2012-01-01', endDate: '2016-12-31' },
      '2026-06-30',
    );
    expect([
      tax?.halfExemptShareMinor,
      tax?.laterShareMinor,
      tax?.taxableMinor,
      tax?.taxMinor,
    ]).toEqual([10_960_000n, 7_310_000n, 5_480_000n, 493_200n]);
  });

  it('fully exempts the part for service to 2009', () => {
    const tax = endOfServiceTax(
      10_000_000n,
      { startDate: '2000-01-01', endDate: '2009-12-31' },
      '2026-06-30',
    );
    expect([tax?.fullyExemptShareMinor, tax?.taxMinor]).toEqual([10_000_000n, 0n]);
  });
});

describe('end-of-service through the pack', () => {
  const input = (employment: { startDate: string; endDate?: string } | undefined) => ({
    countryCode: 'JO',
    ...june,
    currencyCode: 'JOD',
    currencyExponent: 3,
    snapshot: {
      employmentId: 'e-1',
      ...(employment === undefined ? {} : { employment }),
      compensation: {
        currencies: [
          {
            currencyCode: 'JOD',
            recurring: [
              {
                componentCode: 'BASIC',
                payrollTreatmentCode: 'jo.basic',
                amount: money(730_000n),
                effectiveFrom: '2024-01-01',
              },
            ],
          },
        ],
      },
    },
    earnings: [
      { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amount: money(730_000n) },
    ],
    deductions: [],
  });

  it('adds the Article 32 line and its tax line, with no Social Security, for a person outside it', () => {
    const port = jordanCountryRules({ profileFor: () => outside });
    const output = port.apply(input({ startDate: '2024-01-01', endDate: '2026-06-30' }));
    const pay = pick(output?.earnings, 'jo-end-of-service');
    const tax = pick(output?.deductions, 'jo-eos-income-tax');
    const ssc = pick(output?.deductions, 'jo-ssc-employee');

    expect(output?.blockers ?? []).toEqual([]);
    expect([pay.amount.amountMinor, pay.statutory?.warnings]).toEqual([
      1_824_000n,
      ['end_of_service_check'],
    ]);
    // All service from 2015 and under 15,000: nothing taxable, and no split to assume.
    expect([tax.amount.amountMinor, tax.statutory?.liabilityKind, tax.statutory?.warnings]).toEqual(
      [0n, 'income_tax', []],
    );
    expect([ssc.amount.amountMinor, ssc.statutory?.warnings.includes('outside_ssc_check')]).toEqual(
      [0n, true],
    );
  });

  it('taxes a gratuity HR entered by contract, and never adds a second one', () => {
    const port = jordanCountryRules({ profileFor: () => outside });
    const base = input({ startDate: '2010-01-01', endDate: '2026-06-30' });
    const output = port.apply({
      ...base,
      earnings: [
        ...base.earnings,
        {
          componentCode: 'EOS',
          payrollTreatmentCode: 'jo.end_of_service',
          amount: money(40_000_000n),
        },
      ],
    });

    expect(output?.earnings.some((l) => l.code === 'jo-end-of-service')).toBe(false);
    const tax = output?.deductions.find((l) => l.code === 'jo-eos-income-tax');
    expect(tax?.amount.amountMinor).toBeGreaterThan(0n);
    expect(tax?.statutory?.warnings).toEqual(['end_of_service_tax_split_assumed']);
  });

  it('still refuses to guess when the service dates are not known', () => {
    const port = jordanCountryRules({ profileFor: () => DEFAULT_PROFILE });
    const base = input(undefined);
    const output = port.apply({
      ...base,
      earnings: [
        ...base.earnings,
        {
          componentCode: 'EOS',
          payrollTreatmentCode: 'jo.end_of_service',
          amount: money(5_000_000n),
        },
      ],
    });
    expect(output?.blockers?.map((b) => b.code)).toEqual(['jo_end_of_service_manual']);
  });
});
