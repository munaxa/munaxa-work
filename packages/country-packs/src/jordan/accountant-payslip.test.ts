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

/** The owner's second and third slips from the same accountant (12 Dec 2026). */
const slip = (
  basic: number,
  otherIncomeMinor: bigint,
  sscWageMinor: bigint,
): JordanPayslipInput => {
  const base = accountantsEmployee(sscWageMinor);
  const recurring = [
    { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', fullMonthAmountMinor: JOD(basic) },
    base.recurring[1]!,
  ];
  return {
    ...base,
    paid: [
      { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(basic) },
      base.paid[1]!,
      ...(otherIncomeMinor === 0n
        ? []
        : [
            {
              componentCode: 'OTHER',
              payrollTreatmentCode: 'jo.variable_bonus',
              amountMinor: otherIncomeMinor,
            },
          ]),
    ],
    recurring,
  };
};

describe("the accountant's second and third payslips", () => {
  it('basic 1,701 + site 200: Social Security 138.206 (basic × 13/12), tax 20.050', () => {
    const result = calculateJordanPayslip(slip(1_701, 0n, fils('1842.75')));

    expect(result.ssc?.employeeMinor).toBe(fils('138.206'));
    expect(result.withholding?.incomeTax.taxMinor).toBe(fils('20.05'));
    // 1,901 − 138.206 − 20.050; the slip's provident fund 34.020 and other 1.000 give 1,707.724.
    expect(result.netMinor).toBe(fils('1742.744'));
  });

  it('other income of 4,187.349 is taxed on the whole month × 12, to the fils: 981.254', () => {
    const result = calculateJordanPayslip(slip(1_871, fils('4187.349'), fils('2026.917')));

    expect(result.taxablePayMinor).toBe(fils('6258.349'));
    expect(result.withholding?.annualTaxableMinor).toBe(fils('57100.188'));
    expect(result.withholding?.incomeTax.taxMinor).toBe(fils('981.254'));
    expect(result.ssc?.employeeMinor).toBe(fils('152.019'));
    // 6,258.349 − 152.019 − 981.254; provident 37.420 and other 1.000 give the slip's 5,086.656.
    expect(result.netMinor).toBe(fils('5125.076'));
  });
});

describe('a company that pays a 13th salary (owner, 12 Dec 2026)', () => {
  const noWageRecorded = (basic: number): JordanPayslipInput => {
    const input = slip(basic, 0n, 0n);
    return {
      ...input,
      profile: family({ ssc: { ...DEFAULT_PROFILE.ssc } }),
      extraSalariesPerYear: 1,
    };
  };

  it('works the Social Security wage out as basic × 13/12 when HR recorded none', () => {
    expect(calculateJordanPayslip(noWageRecorded(1_871)).ssc?.employeeMinor).toBe(fils('152.019'));
    expect(calculateJordanPayslip(noWageRecorded(1_701)).ssc?.employeeMinor).toBe(fils('138.206'));
  });

  it('takes basic × 14/12 for a 13th and a 14th salary', () => {
    const result = calculateJordanPayslip({ ...noWageRecorded(1_200), extraSalariesPerYear: 2 });
    expect(result.ssc?.contributionWageMinor).toBe(JOD(1_400));
  });

  it('adds nothing for a company without extra salaries', () => {
    const result = calculateJordanPayslip({ ...noWageRecorded(1_871), extraSalariesPerYear: 0 });
    expect(result.ssc?.contributionWageMinor).toBe(JOD(1_871));
  });
});
