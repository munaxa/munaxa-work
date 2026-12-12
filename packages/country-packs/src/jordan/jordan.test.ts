import { describe, expect, it } from 'vitest';

import { overlaps, type RuleMetadata } from '../core/rules.js';

import { exemptionsFor } from './exemptions.js';
import { annualLiability, monthlyWithholding, progressive } from './income-tax.js';
import { calculateJordanPayslip } from './payslip.js';
import { DEFAULT_PROFILE, type JordanEmployeeProfile } from './profile.js';
import {
  ANNUAL_BRACKETS,
  EXEMPTIONS,
  JOD,
  MINIMUM_WAGES,
  MONTHLY_WITHHOLDING_BRACKETS,
  NATIONAL_CONTRIBUTION_ANNUAL,
  NATIONAL_CONTRIBUTION_MONTHLY,
  OVERTIME_RATES,
  UNUSED_LEAVE_ON_LEAVING,
  WORKING_TIME,
  jordanAttendancePolicyFigures,
  END_OF_SERVICE_PAY,
  ADVANCE_INSTALMENT_CAPS,
  END_OF_SERVICE_TAX,
  SSC_CEILINGS,
  SSC_HAZARDOUS_SURCHARGE,
  SSC_SCHEMES,
} from './rules.js';
import { JORDAN_SOURCES } from './sources.js';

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
    minimumWages: MINIMUM_WAGES,
    overtime: OVERTIME_RATES,
    workingTime: WORKING_TIME,
    unusedLeave: UNUSED_LEAVE_ON_LEAVING,
    endOfServicePay: END_OF_SERVICE_PAY,
    advanceInstalment: ADVANCE_INSTALMENT_CAPS,
    endOfServiceTax: END_OF_SERVICE_TAX,
    ...Object.fromEntries(
      [
        'private_sector',
        'public_sector_civil',
        'military_security',
        'retirement_law_member',
        'small_new_firm_under_28',
        'outside_ssc_other',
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

describe('monthly withholding (annual brackets ÷ 12, ADR-0100)', () => {
  it('treats the month as a year, takes the exemptions and the Article 11 brackets, and withholds a twelfth', () => {
    const result = monthlyWithholding(
      JOD(2_000),
      exemptionsFor(DEFAULT_PROFILE, 2026),
      '2026-03-31',
    );
    if ('blocked' in result) throw new Error('blocked');
    expect(result.monthlyExemptionMinor).toBe(JOD(750));
    expect(result.excessMinor).toBe(JOD(1_250));
    expect(result.annualTaxableMinor).toBe(JOD(15_000));
    expect(result.annualIncomeTax.taxMinor).toBe(JOD(1_500));
    expect(result.incomeTax.taxMinor).toBe(JOD(125));
  });

  it('withholds nothing below the monthly exemption', () => {
    expect(payslip(700).withholding?.incomeTax.taxMinor).toBe(0n);
  });

  it('adds a twelfth of the annual national contribution above JOD 200,000', () => {
    const result = payslip(20_000);
    expect(result.withholding?.excessMinor).toBe(JOD(19_250));
    expect(result.withholding?.annualTaxableMinor).toBe(JOD(231_000));
    expect(result.withholding?.nationalContributionMinor).toBe(fils(25.833));
    expect(result.withholding?.incomeTax.taxMinor).toBe(fils(4_604.167));
  });

  it('withholds the annual liability over twelve equal months, give or take the fils rounding', () => {
    const monthly = payslip(1_500).withholding?.incomeTax.taxMinor ?? 0n;
    const annual =
      annualLiability(JOD(18_000), exemptionsFor(DEFAULT_PROFILE, 2026), 2026)?.totalMinor ?? 0n;
    expect(monthly * 12n - annual).toBe(fils(0.004));
  });
});

describe('working time (Labour Law Article 56)', () => {
  it('gives an attendance policy 8 hours a day, 48 a week, breaks not counted, week from Saturday', () => {
    expect(jordanAttendancePolicyFigures('2026-12-09')).toEqual({
      dailyLimitMinutes: 480,
      weeklyLimitMinutes: 2_880,
      deductUnpunchedBreaks: true,
      weekStartsOn: 6,
    });
  });
});
