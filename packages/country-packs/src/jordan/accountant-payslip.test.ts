import { describe, expect, it } from 'vitest';

import { calculateJordanPayslip, type JordanPayslipInput } from './payslip.js';
import { DEFAULT_PROFILE } from './profile.js';
import { JOD } from './rules.js';
import { family, fils } from './worked-example-support.js';

/**
 * The payslip a Jordanian accountant calculated for a real employee (owner, 12 Dec 2026): basic
 * 1,871 + site allowance 200, family exemption 18,000, Social Security 152.019, income tax 36.267.
 * Munaxa must give the same figures to the fils (ADR-0100).
 */
const SLIP_MONTH = { periodStart: '2026-11-01', periodEnd: '2026-11-30' } as const;

const accountantsEmployee = (sscWageMinor?: bigint): JordanPayslipInput => ({
  ...SLIP_MONTH,
  paid: [
    { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(1_871) },
    { componentCode: 'SITE', payrollTreatmentCode: 'jo.site_allowance', amountMinor: JOD(200) },
  ],
  payReductionsMinor: 0n,
  recurring: [
    { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', fullMonthAmountMinor: JOD(1_871) },
    {
      componentCode: 'SITE',
      payrollTreatmentCode: 'jo.site_allowance',
      fullMonthAmountMinor: JOD(200),
    },
  ],
  profile: family({
    ssc: {
      ...DEFAULT_PROFILE.ssc,
      ...(sscWageMinor === undefined
        ? {}
        : { contributionWages: [{ year: 2026, wageMinor: sscWageMinor }] }),
    },
  }),
});

describe("the accountant's payslip, 12 Dec 2026", () => {
  it('withholds 36.267 income tax: (2,071 × 12 − 18,000) on the yearly brackets, ÷ 12', () => {
    const result = calculateJordanPayslip(accountantsEmployee(fils('2026.917')));

    expect(result.withholding?.monthlyExemptionMinor).toBe(JOD(1_500));
    expect(result.withholding?.annualTaxableMinor).toBe(JOD(6_852));
    expect(result.withholding?.annualIncomeTax.taxMinor).toBe(fils('435.2'));
    expect(result.withholding?.incomeTax.taxMinor).toBe(fils('36.267'));
    expect(result.withholding?.nationalContributionMinor).toBe(0n);
  });

  it('takes 152.019 Social Security on the wage the company reported for 2026', () => {
    const result = calculateJordanPayslip(accountantsEmployee(fils('2026.917')));

    expect(result.ssc?.contributionWageMinor).toBe(fils('2026.917'));
    expect(result.ssc?.employeeMinor).toBe(fils('152.019'));
  });

  it('leaves the site allowance out of the Social Security wage but taxes it', () => {
    const result = calculateJordanPayslip(accountantsEmployee());

    expect(result.taxablePayMinor).toBe(JOD(2_071));
    expect(result.ssc?.contributionWageMinor).toBe(JOD(1_871));
    expect(result.ssc?.employeeMinor).toBe(fils('140.325'));
  });

  it('nets 1,882.714 before the provident fund and other deductions', () => {
    const result = calculateJordanPayslip(accountantsEmployee(fils('2026.917')));

    // 2,071 − 152.019 − 36.267: the provident fund (37.420) and the other deductions (14.813) are
    // Payroll's lines, not the pack's, and take the net to the slip's 1,830.481.
    expect(result.netMinor).toBe(fils('1882.714'));
  });
});
