import { describe, expect, it } from 'vitest';

import { calculateJordanPayslip } from './payslip.js';
import { DEFAULT_PROFILE } from './profile.js';
import { JOD } from './rules.js';
import { socialSecurity } from './social-security.js';

/** The 2027 stand-in ceiling and the minimum wage check (8 Dec 2026). */

const payslipFor = (salary: number, periodEnd: string) =>
  calculateJordanPayslip({
    periodStart: `${periodEnd.slice(0, 8)}01`,
    periodEnd,
    paid: [{ componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(salary) }],
    payReductionsMinor: 0n,
    recurring: [
      {
        componentCode: 'BASIC',
        payrollTreatmentCode: 'jo.basic',
        fullMonthAmountMinor: JOD(salary),
      },
    ],
    profile: DEFAULT_PROFILE,
  });

describe('2027 Social Security ceiling, not yet published', () => {
  it('keeps January 2027 payroll running on the 2026 figure', () => {
    const result = socialSecurity(JOD(10_000), DEFAULT_PROFILE, '2027-01-31');
    if ('blocked' in result) throw new Error('blocked');
    expect(result.contributionWageMinor).toBe(JOD(3_733));
  });

  it('flags every 2027 line for review so nobody takes it for the published figure', () => {
    const result = payslipFor(1_000, '2027-01-31');
    const warning = result.warnings.find((w) => w.code === 'ssc_ceiling_provisional');
    expect(warning?.severity).toBe('review');
  });

  it('does not flag 2026, whose figure is published', () => {
    const result = payslipFor(1_000, '2026-06-30');
    expect(result.warnings.map((w) => w.code)).not.toContain('ssc_ceiling_provisional');
  });
});

describe('minimum wage (JOD 290, 2025 to 2027)', () => {
  it('flags a monthly wage below JOD 290 for review', () => {
    const warning = payslipFor(250, '2026-03-31').warnings.find(
      (w) => w.code === 'below_minimum_wage',
    );
    expect(warning?.severity).toBe('review');
    expect(warning?.en).toContain('290.000');
  });

  it('accepts exactly JOD 290', () => {
    const codes = payslipFor(290, '2026-03-31').warnings.map((w) => w.code);
    expect(codes).not.toContain('below_minimum_wage');
  });

  it('applies no figure before 2025, which this pack has not read', () => {
    const codes = payslipFor(200, '2024-03-31').warnings.map((w) => w.code);
    expect(codes).not.toContain('below_minimum_wage');
  });
});
