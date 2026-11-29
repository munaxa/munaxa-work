import { describe, expect, it } from 'vitest';

import { overlaps, type RuleMetadata } from '../core/rules.js';

import { classifyComponent } from './components.js';
import { jordanCountryRules } from './country-rule-port.js';
import { exemptionsFor } from './exemptions.js';
import { annualLiability, monthlyWithholding, progressive } from './income-tax.js';
import { calculateJordanPayslip, type JordanPayslipInput } from './payslip.js';
import { DEFAULT_PROFILE, type JordanEmployeeProfile } from './profile.js';
import {
  ANNUAL_BRACKETS,
  EXEMPTIONS,
  JOD,
  MONTHLY_WITHHOLDING_BRACKETS,
  NATIONAL_CONTRIBUTION_ANNUAL,
  NATIONAL_CONTRIBUTION_MONTHLY,
  SSC_CEILINGS,
  SSC_HAZARDOUS_SURCHARGE,
  SSC_SCHEMES,
} from './rules.js';
import { socialSecurity } from './social-security.js';
import { JORDAN_SOURCES } from './sources.js';
import { WORKED_EXAMPLES } from './worked-examples.js';

const annualBands = ANNUAL_BRACKETS[0]?.value ?? [];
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

describe('rule register', () => {
  const sets: Record<string, readonly RuleMetadata[]> = {
    annual: ANNUAL_BRACKETS,
    monthly: MONTHLY_WITHHOLDING_BRACKETS,
    ncAnnual: NATIONAL_CONTRIBUTION_ANNUAL,
    ncMonthly: NATIONAL_CONTRIBUTION_MONTHLY,
    exemptions: EXEMPTIONS,
    ceilings: SSC_CEILINGS,
    hazardous: SSC_HAZARDOUS_SURCHARGE,
    ...Object.fromEntries(
      [
        'private_sector',
        'public_sector_civil',
        'military_security',
        'retirement_law_member',
        'small_new_firm_under_28',
      ].map((category) => [
        category,
        SSC_SCHEMES.filter((rule) => rule.value.category === category),
      ]),
    ),
  };

  it.each(Object.entries(sets))('%s rules never overlap in time', (_name, rules) => {
    expect(overlaps(rules)).toEqual([]);
  });

  it('cites only sources that are in the register', () => {
    const known = new Set(JORDAN_SOURCES.map((source) => source.sourceId));
    const cited = Object.values(sets).flatMap((rules) =>
      rules.flatMap((rule) => rule.citations.map((c) => c.sourceId)),
    );
    expect(cited.filter((id) => !known.has(id))).toEqual([]);
  });

  it('gives every rule a unique identifier and at least one citation', () => {
    const all = Object.values(sets).flat();
    expect(new Set(all.map((rule) => rule.ruleId)).size).toBe(all.length);
    expect(all.filter((rule) => rule.citations.length === 0)).toEqual([]);
  });
});

describe('progressive income tax (Law Art. 11)', () => {
  it('splits JOD 25,000 across the bands instead of applying one rate', () => {
    const result = progressive(JOD(25_000), annualBands);
    expect(result.slices.map((slice) => slice.taxMinor)).toEqual([
      JOD(250),
      JOD(500),
      JOD(750),
      JOD(1_000),
      JOD(1_250),
    ]);
    expect(result.taxMinor).toBe(JOD(3_750));
    // The flat-rate mistake would be 25% of everything.
    expect(result.taxMinor).not.toBe(JOD(6_250));
  });

  it('is zero on zero income', () => {
    expect(progressive(0n, annualBands).taxMinor).toBe(0n);
  });

  it.each([
    [5_000, 250],
    [10_000, 750],
    [15_000, 1_500],
    [20_000, 2_500],
    [1_000_000, 247_500],
  ])('is exact at the JOD %i boundary', (income, tax) => {
    expect(progressive(JOD(income), annualBands).taxMinor).toBe(JOD(tax));
  });

  it.each([
    [4_999, 249.95],
    [5_001, 250.1],
    [9_999, 749.9],
    [10_001, 750.15],
    [14_999, 1_499.85],
    [15_001, 1_500.2],
    [19_999, 2_499.8],
    [20_001, 2_500.25],
    [999_999, 247_499.75],
    [1_000_001, 247_500.3],
  ])('steps by the next band’s rate one dinar either side: JOD %i', (income, tax) => {
    expect(progressive(JOD(income), annualBands).taxMinor).toBe(fils(tax));
  });

  it('adds the 1% national contribution only above JOD 200,000', () => {
    const exemptions = exemptionsFor(DEFAULT_PROFILE, 2026);
    expect(annualLiability(JOD(209_000), exemptions, 2026)?.nationalContributionMinor).toBe(0n);
    expect(annualLiability(JOD(259_000), exemptions, 2026)?.nationalContributionMinor).toBe(
      JOD(500),
    );
  });
});

describe('exemptions (Law Arts. 4 and 9)', () => {
  it('gives a single resident only the personal exemption', () => {
    expect(exemptionsFor(DEFAULT_PROFILE, 2026).totalMinor).toBe(JOD(9_000));
  });

  it('does not grant the dependants exemption for being married without the certificate', () => {
    const result = exemptionsFor({ ...DEFAULT_PROFILE, claimsDependantsExemption: true }, 2026);
    expect(result.totalMinor).toBe(JOD(9_000));
    expect(result.warnings.map((w) => w.code)).toContain('dependants_without_certificate');
  });

  it('grants one dependants exemption however many dependants', () => {
    const result = exemptionsFor(
      { ...DEFAULT_PROFILE, familyStatusCertificateFiled: true, claimsDependantsExemption: true },
      2026,
    );
    expect(result.totalMinor).toBe(JOD(18_000));
  });

  it('caps the additional exemptions per person and at three children, never double counting', () => {
    const result = exemptionsFor(
      {
        ...DEFAULT_PROFILE,
        familyStatusCertificateFiled: true,
        claimsDependantsExemption: true,
        documentedCosts: {
          taxpayerMinor: JOD(5_000),
          spouseMinor: JOD(5_000),
          childrenMinor: [JOD(2_000), JOD(2_000), JOD(2_000), JOD(2_000)],
        },
      },
      2026,
    );
    expect(result.totalMinor).toBe(JOD(23_000));
    expect(result.lines.filter((line) => line.code === 'personal')).toHaveLength(1);
  });

  it('uses the 2019 amounts for 2019 and the 2020 amounts after', () => {
    expect(exemptionsFor(DEFAULT_PROFILE, 2019).totalMinor).toBe(JOD(10_000));
    expect(exemptionsFor(DEFAULT_PROFILE, 2020).totalMinor).toBe(JOD(9_000));
  });

  it('refuses a year with no exemption rule rather than guessing', () => {
    const result = exemptionsFor(DEFAULT_PROFILE, 2018);
    expect(result.warnings.map((w) => w.code)).toContain('exemption_rule_missing');
  });

  it('gives a non-resident non-Jordanian nothing and a non-resident Jordanian only the dependants exemption for dependants in Jordan', () => {
    expect(
      exemptionsFor(
        { ...DEFAULT_PROFILE, residency: 'non_resident', nationality: 'non_jordanian' },
        2026,
      ).totalMinor,
    ).toBe(0n);
    expect(
      exemptionsFor(
        {
          ...DEFAULT_PROFILE,
          residency: 'non_resident',
          familyStatusCertificateFiled: true,
          claimsDependantsExemption: true,
          dependantsResideInJordan: true,
        },
        2026,
      ).totalMinor,
    ).toBe(JOD(9_000));
  });

  it('adds JOD 2,000 per certified person with a disability outside the Article 9 cap', () => {
    const result = exemptionsFor({ ...DEFAULT_PROFILE, certifiedDisabilityPersons: 2 }, 2026);
    expect(result.totalMinor).toBe(JOD(13_000));
  });
});

describe('monthly withholding (Instructions No. 2 of 2019)', () => {
  it('withholds on pay above one twelfth of the exemptions with the 416-dinar table', () => {
    const result = monthlyWithholding(
      JOD(2_000),
      exemptionsFor(DEFAULT_PROFILE, 2026),
      '2026-03-31',
    );
    if ('blocked' in result) throw new Error('blocked');
    expect(result.monthlyExemptionMinor).toBe(JOD(750));
    expect(result.excessMinor).toBe(JOD(1_250));
    expect(result.incomeTax.taxMinor).toBe(fils(125.2));
  });

  it('withholds nothing below the monthly exemption', () => {
    expect(payslip(700).withholding?.incomeTax.taxMinor).toBe(0n);
  });

  it('adds the monthly national contribution above JOD 16,666', () => {
    const result = payslip(20_000);
    expect(result.withholding?.excessMinor).toBe(JOD(19_250));
    expect(result.withholding?.nationalContributionMinor).toBe(fils(25.84));
    expect(result.withholding?.incomeTax.taxMinor).toBe(fils(4_604.5));
  });

  it('documents the gap between twelve months of withholding and the annual liability', () => {
    const monthly = payslip(1_500).withholding?.incomeTax.taxMinor ?? 0n;
    const annual =
      annualLiability(JOD(18_000), exemptionsFor(DEFAULT_PROFILE, 2026), 2026)?.totalMinor ?? 0n;
    expect(monthly * 12n - annual).toBe(fils(0.4));
  });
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
    expect('blocked' in socialSecurity(JOD(1_000), DEFAULT_PROFILE, '2027-01-31')).toBe(true);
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

  it('ignores other countries and non-dinar blocks', () => {
    const port = jordanCountryRules();
    expect(port.apply(portInput({ countryCode: 'SA' }))).toBeUndefined();
    expect(port.apply(portInput({ currencyCode: 'USD' }))).toBeUndefined();
  });

  it('produces SSC and income tax lines with the employer share recorded but not deducted', () => {
    const output = jordanCountryRules().apply(portInput());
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
