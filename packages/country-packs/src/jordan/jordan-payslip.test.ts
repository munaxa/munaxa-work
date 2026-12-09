import { describe, expect, it } from 'vitest';

import { classifyComponent } from './components.js';
import { jordanCountryRules } from './country-rule-port.js';
import { exemptionsFor } from './exemptions.js';
import { annualLiability } from './income-tax.js';
import { calculateJordanPayslip, type JordanPayslipInput } from './payslip.js';
import { DEFAULT_PROFILE, type JordanEmployeeProfile } from './profile.js';
import { JOD } from './rules.js';
import { socialSecurity } from './social-security.js';
import { WORKED_EXAMPLES } from './worked-examples.js';

/** Social Security, component classification, the worked examples and the Payroll port. */

const fils = (value: number): bigint => BigInt(Math.round(value * 1_000));

const payslip = (
  salary: number,
  profile: JordanEmployeeProfile = DEFAULT_PROFILE,
  period = { periodStart: '2026-03-01', periodEnd: '2026-03-31' },
): ReturnType<typeof calculateJordanPayslip> =>
  calculateJordanPayslip({
    ...period,
    paid: [{ componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(salary) }],
    payReductionsMinor: 0n,
    recurring: [
      {
        componentCode: 'BASIC',
        payrollTreatmentCode: 'jo.basic',
        fullMonthAmountMinor: JOD(salary),
      },
    ],
    profile,
  });

describe('Social Security (Law No. 1 of 2014)', () => {
  it('deducts 7.5% from the employee and charges 14.25% to the employer, separately', () => {
    const result = socialSecurity(JOD(1_000), DEFAULT_PROFILE, '2026-03-31');
    if ('blocked' in result) throw new Error('blocked');
    expect(result.employeeMinor).toBe(JOD(75));
    expect(result.employerMinor).toBe(fils(142.5));
  });

  it('never deducts the employer share from net pay', () => {
    const result = payslip(1_000);
    expect(result.netMinor).toBe(JOD(1_000) - JOD(75) - fils(12.5));
    expect(result.employerCostMinor).toBe(JOD(1_000) + fils(142.5));
  });

  it.each([
    [3_732, 3_732],
    [3_733, 3_733],
    [3_734, 3_733],
    [10_000, 3_733],
  ])('caps a wage of JOD %i at %i in 2026', (wage, contributionWage) => {
    const result = socialSecurity(JOD(wage), DEFAULT_PROFILE, '2026-06-30');
    if ('blocked' in result) throw new Error('blocked');
    expect(result.contributionWageMinor).toBe(JOD(contributionWage));
  });

  it('uses the 2025 ceiling for a 2025 period, not the 2026 one', () => {
    const result = socialSecurity(JOD(10_000), DEFAULT_PROFILE, '2025-12-31');
    if ('blocked' in result) throw new Error('blocked');
    expect(result.contributionWageMinor).toBe(JOD(3_668));
  });

  it('refuses a year with no ceiling rule', () => {
    expect('blocked' in socialSecurity(JOD(1_000), DEFAULT_PROFILE, '2028-01-31')).toBe(true);
  });

  it('applies the public-sector scheme only to public-sector employees', () => {
    const result = socialSecurity(
      JOD(1_000),
      { ...DEFAULT_PROFILE, ssc: { category: 'public_sector_civil' } },
      '2026-03-31',
    );
    if ('blocked' in result) throw new Error('blocked');
    expect([result.employeeMinor, result.employerMinor]).toEqual([JOD(65), JOD(130)]);
  });

  it('refuses unverified categories rather than applying a guessed rate', () => {
    for (const category of ['military_security', 'small_new_firm_under_28'] as const) {
      expect(
        'blocked' in
          socialSecurity(JOD(1_000), { ...DEFAULT_PROFILE, ssc: { category } }, '2026-03-31'),
      ).toBe(true);
    }
  });

  it('charges nothing to persons under the civil or military retirement laws', () => {
    const result = socialSecurity(
      JOD(1_000),
      { ...DEFAULT_PROFILE, ssc: { category: 'retirement_law_member' } },
      '2026-03-31',
    );
    if ('blocked' in result) throw new Error('blocked');
    expect([result.employeeMinor, result.employerMinor]).toEqual([0n, 0n]);
  });

  it('adds the 1% hazardous surcharge to the employer only', () => {
    const result = socialSecurity(
      JOD(1_000),
      { ...DEFAULT_PROFILE, ssc: { category: 'private_sector', hazardousOccupation: true } },
      '2026-03-31',
    );
    if ('blocked' in result) throw new Error('blocked');
    expect([result.employeeMinor, result.employerMinor]).toEqual([JOD(75), fils(152.5)]);
  });

  it('never applies the historical 5.5% schedule to a current period', () => {
    const result = socialSecurity(JOD(1_000), DEFAULT_PROFILE, '2026-03-31');
    if ('blocked' in result) throw new Error('blocked');
    expect(result.employeeRateBasisPoints).toBe(750n);
  });

  it('rounds half up to the fils', () => {
    const result = socialSecurity(JOD(5_000), DEFAULT_PROFILE, '2026-03-31');
    if ('blocked' in result) throw new Error('blocked');
    expect(result.employerMinor).toBe(531_953n);
  });
});

describe('component classification', () => {
  it('treats income tax and Social Security differently where the law does', () => {
    expect(classifyComponent('jo.overtime')).toMatchObject({ tax: 'taxable', ssc: 'excluded' });
    expect(classifyComponent('jo.annual_grant')).toMatchObject({ tax: 'taxable', ssc: 'excluded' });
    expect(classifyComponent('jo.sales_commission')).toMatchObject({
      tax: 'taxable',
      ssc: 'included',
    });
    expect(classifyComponent('jo.meal_in_kind')).toMatchObject({ tax: 'exempt', ssc: 'excluded' });
  });

  it('warns about an unknown code and taxes it', () => {
    const result = calculateJordanPayslip({
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
      paid: [{ componentCode: 'X', payrollTreatmentCode: 'mystery', amountMinor: JOD(1_000) }],
      payReductionsMinor: 0n,
      recurring: [
        { componentCode: 'X', payrollTreatmentCode: 'mystery', fullMonthAmountMinor: JOD(1_000) },
      ],
      profile: DEFAULT_PROFILE,
    });
    expect(result.warnings.map((w) => w.code)).toContain('component_unclassified');
    expect(result.taxablePayMinor).toBe(JOD(1_000));
  });

  it('takes unpaid leave off the taxable pay', () => {
    const input: JordanPayslipInput = {
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
      paid: [{ componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(1_000) }],
      payReductionsMinor: JOD(200),
      recurring: [
        {
          componentCode: 'BASIC',
          payrollTreatmentCode: 'jo.basic',
          fullMonthAmountMinor: JOD(1_000),
        },
      ],
      profile: DEFAULT_PROFILE,
    };
    expect(calculateJordanPayslip(input).taxablePayMinor).toBe(JOD(800));
  });
});

describe('worked examples (hand-computed expectations)', () => {
  it.each(WORKED_EXAMPLES.map((example) => [example.id, example.title, example] as const))(
    'example %i: %s',
    (_id, _title, example) => {
      const result = calculateJordanPayslip(example.input);
      const { warning, ...amounts } = example.expected;
      const actual: Record<string, bigint | undefined> = {
        sscEmployeeMinor: result.ssc?.employeeMinor,
        sscEmployerMinor: result.ssc?.employerMinor,
        monthlyExemptionMinor: result.withholding?.monthlyExemptionMinor,
        incomeTaxMinor: result.withholding?.incomeTax.taxMinor,
        nationalContributionMinor: result.withholding?.nationalContributionMinor,
        netMinor: result.netMinor,
        employerCostMinor: result.employerCostMinor,
      };
      const picked = Object.fromEntries(Object.keys(amounts).map((key) => [key, actual[key]]));

      expect(picked).toEqual(amounts);
      if (warning !== undefined) expect(result.warnings.map((w) => w.code)).toContain(warning);
      expect(result.explanation.en).toContain('Net salary');
      expect(result.explanation.ar).toContain('صافي الراتب');
    },
  );

  it.each(
    WORKED_EXAMPLES.filter((example) => example.annual !== undefined).map(
      (example) => [example.id, example] as const,
    ),
  )('example %i: annual liability matches the hand calculation', (_id, example) => {
    const exemptions = exemptionsFor(example.input.profile, 2026);
    expect(annualLiability(example.annual?.incomeMinor ?? 0n, exemptions, 2026)?.totalMinor).toBe(
      example.annual?.liabilityMinor,
    );
  });

  it('has at least twenty examples', () => {
    expect(WORKED_EXAMPLES.length).toBeGreaterThanOrEqual(20);
  });
});

describe('Payroll port adapter', () => {
  const portInput = (
    overrides: Partial<{ countryCode: string; currencyCode: string; salary: number }> = {},
  ) => {
    const salary = JOD(overrides.salary ?? 1_000);
    const currencyCode = overrides.currencyCode ?? 'JOD';
    const money = { amountMinor: salary, currencyCode, currencyExponent: 3 };
    return {
      countryCode: overrides.countryCode ?? 'JO',
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
      currencyCode,
      currencyExponent: 3,
      snapshot: {
        employmentId: 'emp-1',
        compensation: {
          currencies: [
            {
              currencyCode,
              recurring: [
                {
                  componentCode: 'BASIC',
                  payrollTreatmentCode: 'ordinary',
                  amount: money,
                  effectiveFrom: '2026-01-01',
                },
              ],
            },
          ],
        },
      },
      earnings: [{ componentCode: 'BASIC', payrollTreatmentCode: 'ordinary', amount: money }],
      deductions: [],
    };
  };

  it('ignores other countries', () => {
    const port = jordanCountryRules({ profileFor: () => DEFAULT_PROFILE });
    expect(port.apply(portInput({ countryCode: 'SA' }))).toBeUndefined();
  });

  it('blocks pay in another currency instead of paying it with no SSC or tax', () => {
    const port = jordanCountryRules({ profileFor: () => DEFAULT_PROFILE });
    const output = port.apply(portInput({ currencyCode: 'USD' }));
    expect(output?.earnings).toEqual([]);
    expect(output?.deductions).toEqual([]);
    expect(output?.blockers?.map((b) => [b.code, b.detail?.currencyCode])).toEqual([
      ['jo_currency_not_supported', 'USD'],
    ]);
  });

  it('produces SSC and income tax lines with the employer share recorded but not deducted', () => {
    const output = jordanCountryRules({ profileFor: () => DEFAULT_PROFILE }).apply(portInput());
    expect(output?.deductions.map((line) => [line.code, line.amount.amountMinor])).toEqual([
      ['jo-ssc-employee', JOD(75)],
      ['jo-income-tax', fils(12.5)],
    ]);
    expect(output?.deductions[0]?.statutory?.employerContributionMinor).toBe('142500');
    expect(output?.deductions[0]?.statutory?.explanationAr).toContain('الضمان الاجتماعي');
  });

  it('turns a blocking condition into a blocker instead of a partial payslip', () => {
    const port = jordanCountryRules({
      profileFor: () => ({ ...DEFAULT_PROFILE, ssc: { category: 'military_security' } }),
    });
    const output = port.apply(portInput());
    expect(output?.deductions).toEqual([]);
    expect(output?.blockers?.[0]?.code).toBe('jo_ssc_category_unverified');
  });
});
