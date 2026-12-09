import { describe, expect, it } from 'vitest';

import { calculateJordanPayslip, type JordanPayslipInput } from './payslip.js';
import { DEFAULT_PROFILE, type JordanEmployeeProfile } from './profile.js';
import { jordanProfileFromDocument, parseJordanProfile } from './profile-document.js';

/**
 * The Social Security wage fixes (independent payroll audit, 9 Dec 2026, N-4 to N-6 and finding 6),
 * checked against Coverage Bylaw 14/2015 Arts. 11(B) and 14.
 */

const JOD = (dinars: number): bigint => BigInt(Math.round(dinars * 1000));

const month = (
  wage: number,
  profile: JordanEmployeeProfile = DEFAULT_PROFILE,
  options: {
    readonly periodStart?: string;
    readonly periodEnd?: string;
    readonly effectiveFrom?: string;
    readonly carUse?: number;
    readonly employmentStart?: string;
  } = {},
): JordanPayslipInput => ({
  periodStart: options.periodStart ?? '2026-07-01',
  periodEnd: options.periodEnd ?? '2026-07-31',
  paid: [
    { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(wage) },
    ...(options.carUse === undefined
      ? []
      : [
          {
            componentCode: 'CAR',
            payrollTreatmentCode: 'jo.car_use',
            amountMinor: JOD(options.carUse),
          },
        ]),
  ],
  payReductionsMinor: 0n,
  recurring: [
    {
      componentCode: 'BASIC',
      payrollTreatmentCode: 'jo.basic',
      fullMonthAmountMinor: JOD(wage),
      effectiveFrom: options.effectiveFrom ?? '2025-01-01',
    },
    ...(options.carUse === undefined
      ? []
      : [
          {
            componentCode: 'CAR',
            payrollTreatmentCode: 'jo.car_use',
            fullMonthAmountMinor: JOD(options.carUse),
            effectiveFrom: '2025-01-01',
          },
        ]),
  ],
  profile,
  ...(options.employmentStart === undefined ? {} : { employmentStart: options.employmentStart }),
});

const withSsc = (ssc: Partial<JordanEmployeeProfile['ssc']>): JordanEmployeeProfile => ({
  ...DEFAULT_PROFILE,
  ssc: { category: 'private_sector', ...ssc },
});

const codes = (input: JordanPayslipInput): string[] =>
  calculateJordanPayslip(input).warnings.map((warning) => warning.code);

describe('the Social Security wage', () => {
  it('raises a wage below the minimum wage to it (Bylaw Art. 14(ج)(1), E6)', () => {
    const payslip = calculateJordanPayslip(month(250));
    // 7.5% of 290, not of 250 (18.750).
    expect(payslip.ssc?.contributionWageMinor).toBe(JOD(290));
    expect(payslip.ssc?.employeeMinor).toBe(JOD(21.75));
    expect(payslip.warnings.find((w) => w.code === 'ssc_wage_raised_to_minimum')?.severity).toBe(
      'review',
    );
  });

  it('uses the wage recorded for the year, and never another year’s (N-6)', () => {
    const profile = withSsc({ contributionWages: [{ year: 2026, wageMinor: JOD(1_000) }] });

    const july2026 = calculateJordanPayslip(month(1_500, profile, { effectiveFrom: '2026-07-01' }));
    expect(july2026.ssc?.contributionWageMinor).toBe(JOD(1_000));

    const jan2027 = calculateJordanPayslip(
      month(1_500, profile, { periodStart: '2027-01-01', periodEnd: '2027-01-31' }),
    );
    expect(jan2027.ssc?.contributionWageMinor).toBe(JOD(1_500));
  });

  it('flags for review a derived wage when pay changed after January (E12)', () => {
    expect(codes(month(1_500, DEFAULT_PROFILE, { effectiveFrom: '2026-07-01' }))).toContain(
      'ssc_wage_changed_since_january',
    );
    // Unchanged since January: the derived wage is the January wage; nothing to review.
    expect(codes(month(1_500))).not.toContain('ssc_wage_changed_since_january');
    // A joiner's reference month is the joining month.
    expect(
      codes(
        month(1_500, DEFAULT_PROFILE, {
          effectiveFrom: '2026-03-16',
          employmentStart: '2026-03-16',
        }),
      ),
    ).not.toContain('ssc_wage_changed_since_january');
  });

  it('ignores a wage recorded without a year and asks for the year’s', () => {
    const payslip = calculateJordanPayslip(
      month(1_500, withSsc({ reportedContributionWageMinor: JOD(1_000) })),
    );
    expect(payslip.ssc?.contributionWageMinor).toBe(JOD(1_500));
    expect(payslip.warnings.map((w) => w.code)).toContain('ssc_reported_wage_no_year');
  });

  it('caps a person insured before 1/5/2010 at 5,000, not 3,733 (Art. 14(د)(1), E15b)', () => {
    const payslip = calculateJordanPayslip(month(4_500, withSsc({ insuredBefore20100501: true })));
    expect(payslip.ssc?.contributionWageMinor).toBe(JOD(4_500));
    expect(payslip.ssc?.employeeMinor).toBe(JOD(337.5));
    expect(payslip.warnings.map((w) => w.code)).toContain('ssc_pre_2010_ceiling');

    const general = calculateJordanPayslip(month(4_500));
    expect(general.ssc?.contributionWageMinor).toBe(JOD(3_733));
  });

  it('still refuses the frozen wage above 5,000, now named for 1/5/2010', () => {
    const payslip = calculateJordanPayslip(
      month(6_000, withSsc({ insuredBefore20100501: true, grandfathered2009Ceiling: true })),
    );
    const blocked = payslip.warnings.find((w) => w.code === 'ssc_grandfathered_ceiling_unverified');
    expect(blocked?.severity).toBe('blocking');
    expect(blocked?.en).toContain('1 May 2010');
  });

  it('counts car use as the recorded peers’ allowance, and holds the employee without it (Art. 11(B))', () => {
    const missing = calculateJordanPayslip(month(1_000, DEFAULT_PROFILE, { carUse: 200 }));
    expect(missing.warnings.find((w) => w.code === 'ssc_car_use_amount_missing')?.severity).toBe(
      'blocking',
    );

    const counted = calculateJordanPayslip(
      month(1_000, withSsc({ carUseSscAmountMinor: JOD(50) }), { carUse: 200 }),
    );
    expect(counted.ssc?.contributionWageMinor).toBe(JOD(1_050));
    expect(counted.warnings.map((w) => w.code)).not.toContain('ssc_treatment_unconfirmed');
    // Income tax still sees the whole car payment.
    expect(counted.taxablePayMinor).toBe(JOD(1_200));
  });
});

describe('the stored profile', () => {
  const base = {
    residency: 'resident',
    nationality: 'jordanian',
    familyStatusCertificateFiled: false,
    claimsDependantsExemption: false,
  };

  it('reads yearly wages, the car-use amount and the pre-2010 flag', () => {
    const profile = jordanProfileFromDocument({
      ...base,
      ssc: {
        category: 'private_sector',
        contributionWages: [
          { year: 2026, wageMinor: '1000000' },
          { year: 2025, wageMinor: '950000' },
        ],
        carUseSscAmountMinor: '50000',
        insuredBefore20100501: true,
      },
    });
    expect(profile?.ssc.contributionWages).toEqual([
      { year: 2026, wageMinor: 1_000_000n },
      { year: 2025, wageMinor: 950_000n },
    ]);
    expect(profile?.ssc.carUseSscAmountMinor).toBe(50_000n);
    expect(profile?.ssc.insuredBefore20100501).toBe(true);
  });

  it('refuses a year twice, a year out of range, a wage that is not fils and stray keys', () => {
    for (const contributionWages of [
      [
        { year: 2026, wageMinor: '1' },
        { year: 2026, wageMinor: '2' },
      ],
      [{ year: 1900, wageMinor: '1' }],
      [{ year: 2026, wageMinor: 1000 }],
      [{ year: 2026, wageMinor: '1', note: 'x' }],
      'not a list',
    ]) {
      const checked = parseJordanProfile({
        ...base,
        ssc: { category: 'private_sector', contributionWages },
      });
      expect(checked).toEqual({ ok: false, fields: ['profile.ssc.contributionWages'] });
    }
  });
});
