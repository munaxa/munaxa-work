import { DEFAULT_PROFILE, jordanCountryRules } from '@work/country-packs';
import { calculateEmployment, type CountryRulePort, type EmploymentSnapshot } from '@work/payroll';
import { describe, expect, it } from 'vitest';

/**
 * The Jordan pack as the API composes it, run through Payroll's real pure calculation.
 *
 * This is the seam the composition relies on: the pack's structural port type must satisfy
 * `CountryRulePort`, its lines must land as statutory deductions with their explanation, and the
 * employer's Social Security share must be recorded beside the deduction and never deducted.
 */

const jod = (dinars: bigint) => ({
  amountMinor: dinars * 1_000n,
  currencyCode: 'JOD',
  currencyExponent: 3,
});

const snapshot = (monthly: bigint, startDate = '2024-01-01'): EmploymentSnapshot => ({
  employmentId: 'employment-1',
  capturedAt: new Date('2026-06-30T00:00:00Z'),
  employment: {
    employmentId: 'employment-1',
    status: 'active',
    startDate,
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
            componentId: 'component-1',
            componentCode: 'salary',
            kind: 'base',
            payrollTreatmentCode: 'ordinary',
            proratable: true,
            amount: jod(monthly),
            effectiveFrom: startDate,
            partialPeriod: false,
          },
        ],
        oneTime: [],
      },
    ],
    inputsDigest: 'digest',
    calculationVersion: 1,
  },
});

const calculate = (port: CountryRulePort, monthly: bigint, countryCode = 'JO') =>
  calculateEmployment({
    period: { periodStart: '2026-06-01', periodEnd: '2026-06-30' },
    snapshot: snapshot(monthly),
    policy: {
      basis: 'calendar_days',
      rounding: 'half-up',
      permittedCurrencies: ['JOD'],
      countryCode,
    },
    definitions: [],
    countryRules: port,
    payrollRunId: 'run-1',
    identifier: (kind, sequence) => `${kind}#${sequence}`,
  });

describe('Jordan pack in the payroll calculation', () => {
  const port: CountryRulePort = jordanCountryRules({ profileFor: () => DEFAULT_PROFILE });

  it('holds an employee with no recorded Jordan profile as an exception, not a guessed payslip', () => {
    const outcome = calculate(jordanCountryRules(), 1_000n);

    expect(outcome.ok && outcome.value.results).toEqual([]);
    expect(outcome.ok && outcome.value.exceptions.map((e) => e.code)).toEqual([
      'jo_statutory_profile_missing',
    ]);
  });

  it('deducts Social Security and income tax for a JOD 1,000 salary of a Jordanian entity', () => {
    const outcome = calculate(port, 1_000n);

    expect(outcome.ok && outcome.value.results[0]).toMatchObject({
      net: { amountMinor: 912_500n },
      deductions: [
        {
          deductionCode: 'jo-ssc-employee',
          deductionSource: 'statutory',
          amount: { amountMinor: 75_000n },
          detail: { statutory: { employerContributionMinor: '142500' } },
        },
        {
          deductionCode: 'jo-income-tax',
          deductionSource: 'statutory',
          amount: { amountMinor: 12_500n },
        },
      ],
    });
    const tax = outcome.ok ? outcome.value.results[0]?.deductions[1] : undefined;
    expect(tax?.detail.statutory?.explanationEn).toContain('Exemptions for the year');
  });

  it('leaves a non-Jordanian entity untouched', () => {
    const outcome = calculate(port, 1_000n, 'SA');
    const result = outcome.ok ? outcome.value.results[0] : undefined;

    expect(result?.deductions).toEqual([]);
    expect(result?.net.amountMinor).toBe(1_000_000n);
  });

  it('reports an exception instead of a payslip when a required rule is unverified', () => {
    const military = jordanCountryRules({
      profileFor: () => ({
        residency: 'resident',
        nationality: 'jordanian',
        familyStatusCertificateFiled: false,
        claimsDependantsExemption: false,
        ssc: { category: 'military_security' },
      }),
    });
    const outcome = calculate(military, 1_000n);

    expect(outcome.ok && outcome.value.results).toEqual([]);
    expect(outcome.ok && outcome.value.exceptions.map((e) => e.code)).toEqual([
      'jo_ssc_category_unverified',
    ]);
  });
});
