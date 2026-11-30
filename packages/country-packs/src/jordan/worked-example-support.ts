import { DEFAULT_PROFILE, type JordanEmployeeProfile } from './profile.js';
import type { JordanPayslipInput } from './payslip.js';
import { JOD } from './rules.js';

/**
 * Twenty worked payroll examples, each with its expected figures **computed by hand** from the
 * rules (not copied from the engine's output). The test suite runs every one through the engine
 * and the report prints the engine's trace beside these expectations, so the handbook, the code
 * and the arithmetic are checked against each other.
 *
 * All examples are a 2026 month unless stated, a private-sector employer, and amounts in fils.
 */
export interface WorkedExample {
  readonly id: number;
  readonly title: string;
  readonly assumptions: string;
  readonly input: JordanPayslipInput;
  readonly expected: {
    readonly sscEmployeeMinor?: bigint;
    readonly sscEmployerMinor?: bigint;
    readonly monthlyExemptionMinor?: bigint;
    readonly incomeTaxMinor?: bigint;
    readonly nationalContributionMinor?: bigint;
    readonly netMinor?: bigint;
    readonly employerCostMinor?: bigint;
    /** A warning code the example must raise. */
    readonly warning?: string;
  };
  /** Annual-return check: income for the year and the Article 11 liability, by hand. */
  readonly annual?: {
    readonly incomeMinor: bigint;
    readonly liabilityMinor: bigint;
    readonly note: string;
  };
  readonly en: string;
  readonly ar: string;
  readonly authoritative: boolean;
}

export const fils = (value: string): bigint => {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole) * 1_000n + BigInt(fraction.padEnd(3, '0').slice(0, 3));
};

export const MONTH = { periodStart: '2026-03-01', periodEnd: '2026-03-31' } as const;

export const salary = (
  amount: number,
  profile: JordanEmployeeProfile = DEFAULT_PROFILE,
  extra: readonly { code: string; amount: number }[] = [],
): JordanPayslipInput => ({
  ...MONTH,
  paid: [
    { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(amount) },
    ...extra.map((line) => ({
      componentCode: line.code,
      payrollTreatmentCode: line.code,
      amountMinor: JOD(line.amount),
    })),
  ],
  payReductionsMinor: 0n,
  recurring: [
    { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', fullMonthAmountMinor: JOD(amount) },
  ],
  profile,
});

export const family = (overrides: Partial<JordanEmployeeProfile> = {}): JordanEmployeeProfile => ({
  ...DEFAULT_PROFILE,
  familyStatusCertificateFiled: true,
  claimsDependantsExemption: true,
  ...overrides,
});
