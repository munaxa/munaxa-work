import { DEFAULT_PROFILE, jordanCountryRules } from '@work/country-packs';
import { calculateEmployment, type EmploymentSnapshot } from '@work/payroll';
import { describe, expect, it } from 'vitest';

/**
 * The payslip a Jordanian accountant calculated for a real employee (owner, 12 Dec 2026), run
 * through Payroll's real calculation and the Jordan pack as the API composes them. Every line and
 * the net must match the accountant's slip to the fils (ADR-0100):
 *
 * basic 1,871 + site allowance 200 = 2,071; Social Security 152.019 (on the wage the company
 * reported for 2026, 2,026.917), income tax 36.267 (family exemption 18,000), provident fund 37.420
 * (2% of basic), other deductions 14.813; net 1,830.481.
 */

const jod = (fils: bigint) => ({ amountMinor: fils, currencyCode: 'JOD', currencyExponent: 3 });

const snapshot: EmploymentSnapshot = {
  employmentId: 'employment-1',
  capturedAt: new Date('2026-11-30T00:00:00Z'),
  employment: {
    employmentId: 'employment-1',
    status: 'active',
    startDate: '2020-03-01',
    employmentTypeCode: 'full_time',
    version: 1,
  },
  compensation: {
    currencies: [
      {
        currencyCode: 'JOD',
        currencyExponent: 3,
        recurring: [
          {
            componentId: 'basic',
            componentCode: 'basic',
            kind: 'base',
            payrollTreatmentCode: 'jo.basic',
            proratable: true,
            amount: jod(1_871_000n),
            effectiveFrom: '2026-01-01',
            partialPeriod: false,
          },
          {
            componentId: 'site',
            componentCode: 'site-allowance',
            kind: 'allowance',
            payrollTreatmentCode: 'jo.site_allowance',
            proratable: true,
            amount: jod(200_000n),
            effectiveFrom: '2026-01-01',
            partialPeriod: false,
          },
        ],
        oneTime: [],
      },
    ],
    inputsDigest: 'digest',
    calculationVersion: 1,
  },
  provident: {
    fundVersion: 1,
    employeeBasisPoints: 200,
    employerBasisPoints: 200,
    base: 'basic',
    memberVersion: 1,
    joinedOn: '2020-03-01',
  },
};

const port = jordanCountryRules({
  profileFor: () => ({
    ...DEFAULT_PROFILE,
    familyStatusCertificateFiled: true,
    claimsDependantsExemption: true,
    ssc: {
      ...DEFAULT_PROFILE.ssc,
      contributionWages: [{ year: 2026, wageMinor: 2_026_917n }],
    },
  }),
});

const outcome = calculateEmployment({
  period: { periodStart: '2026-11-01', periodEnd: '2026-11-30' },
  snapshot,
  policy: {
    basis: 'calendar_days',
    rounding: 'half-up',
    permittedCurrencies: ['JOD'],
    countryCode: 'JO',
  },
  definitions: [
    {
      deductionDefinitionId: 'other',
      payrollGroupId: 'group-1',
      code: 'other-deductions',
      name: { en: 'Other deductions', ar: 'اقتطاعات أخرى' },
      deductionSource: 'voluntary',
      payrollTreatmentCode: 'voluntary',
      basis: 'fixed_amount',
      fixedAmount: jod(14_813n),
      roundingMode: 'half-up',
      priority: 100,
      active: true,
      version: 1,
    },
  ],
  countryRules: port,
  payrollRunId: 'run-1',
  identifier: (kind, sequence) => `${kind}#${sequence}`,
});

const result = outcome.ok ? outcome.value.results[0] : undefined;
const amountOf = (code: string): string | undefined =>
  result?.deductions.find((line) => line.deductionCode === code)?.amount.amountMinor.toString();

describe("the accountant's payslip through Payroll and the Jordan pack", () => {
  it('calculates without an exception', () => {
    expect(outcome.ok && outcome.value.exceptions).toEqual([]);
    expect(result?.gross.amountMinor).toBe(2_071_000n);
  });

  it('matches every deduction on the slip', () => {
    expect(amountOf('jo-ssc-employee')).toBe('152019');
    expect(amountOf('jo-income-tax')).toBe('36267');
    expect(amountOf('provident-fund')).toBe('37420');
    expect(amountOf('other-deductions')).toBe('14813');
    expect(result?.totalDeductions.amountMinor).toBe(240_519n);
  });

  it('pays the same net, 1,830.481', () => {
    expect(result?.net.amountMinor).toBe(1_830_481n);
  });
});
