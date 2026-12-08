import type { MoneyAmount } from './money-amount.js';
import type { CalculationDetail, DeductionLine } from './payroll-lines.js';
import type { LoanFacts } from './payroll-snapshot.js';

/**
 * Loan and salary advance repayments (owner, 8 Dec 2026: "HR records loans, payroll deducts").
 *
 * Loans owns the loan; Payroll only takes the instalment due. What was already repaid is Payroll's
 * own fact — the loan lines of finalized, unreversed runs — so the snapshot carries what was still
 * owed when the run was captured, and this file decides how much of it comes off this payslip:
 *
 * - the instalment, or what is left when that is less;
 * - in the month a job ends, what is left, so the final pay settles as much as it can;
 * - never more than the country's cap on one instalment, as a share of the month's wage (Jordan:
 *   Labour Law Art. 47(A), 10%), when the pack states one;
 * - never so much that net pay would fall below zero (`withinNetPay`).
 *
 * Whatever is not taken stays owed, and the next run asks again: a short month moves the rest on.
 */

/** A pack's limit on one instalment, in basis points of the month's wage. */
export interface InstalmentCap {
  readonly basisPoints: number;
  readonly ruleId: string;
}

export interface LoanInputs {
  readonly gross: MoneyAmount;
  readonly loans: readonly LoanFacts[];
  readonly leaving: boolean;
  readonly cap?: InstalmentCap;
}

/** Lower runs first; a loan is the last thing taken, so the first thing given back. */
export const LOAN_PRIORITY = 900;

export const LOAN_TREATMENT = 'loan-repayment';

export const loanLines = (
  context: {
    readonly employmentId: string;
    readonly identifier: (sequence: number) => string;
  },
  inputs: LoanInputs,
  firstSequence: number,
): readonly DeductionLine[] => {
  const lines: DeductionLine[] = [];
  let capLeft = capOf(inputs);

  for (const loan of [...inputs.loans].sort((left, right) =>
    left.loanId.localeCompare(right.loanId),
  )) {
    if (loan.currencyCode !== inputs.gross.currencyCode) continue;
    const remaining = BigInt(loan.remainingMinor);
    if (remaining <= 0n) continue;

    const wanted = inputs.leaving ? remaining : min(BigInt(loan.instalmentMinor), remaining);
    const amount = capLeft === undefined ? wanted : min(wanted, capLeft);
    if (amount <= 0n) continue;
    if (capLeft !== undefined) capLeft -= amount;

    const sequence = firstSequence + lines.length;
    lines.push({
      deductionLineId: context.identifier(sequence),
      employmentId: context.employmentId,
      sequence,
      deductionSource: 'loan_advance',
      deductionCode: loan.kind === 'advance' ? 'salary-advance' : 'loan',
      payrollTreatmentCode: LOAN_TREATMENT,
      amount: { ...inputs.gross, amountMinor: amount },
      calculationReason: reasonOf(inputs.leaving, amount < wanted),
      detail: detailOf(loan, inputs.cap),
      sourceReference: loan.loanId,
      priority: LOAN_PRIORITY,
    });
  }
  return lines;
};

const capOf = (inputs: LoanInputs): bigint | undefined =>
  inputs.cap === undefined
    ? undefined
    : (inputs.gross.amountMinor * BigInt(inputs.cap.basisPoints)) / 10_000n;

const min = (left: bigint, right: bigint): bigint => (left < right ? left : right);

const reasonOf = (leaving: boolean, capped: boolean): string => {
  if (capped) return 'loan_instalment_capped';
  return leaving ? 'loan_settled_on_leaving' : 'loan_instalment';
};

const detailOf = (loan: LoanFacts, cap: InstalmentCap | undefined): CalculationDetail => ({
  loan: {
    loanId: loan.loanId,
    instalmentMinor: loan.instalmentMinor,
    repaidBeforeMinor: loan.repaidMinor,
    remainingBeforeMinor: loan.remainingMinor,
    ...(cap === undefined ? {} : { capBasisPoints: cap.basisPoints, capRuleId: cap.ruleId }),
  },
});

/**
 * Loan lines given back, last first, until net pay is not below zero. Only loan lines: a statutory
 * deduction is never reduced to make room for a loan.
 */
export const withinNetPay = (
  gross: MoneyAmount,
  deductions: readonly DeductionLine[],
): readonly DeductionLine[] => {
  const total = deductions.reduce((sum, line) => sum + line.amount.amountMinor, 0n);
  let shortfall = total - gross.amountMinor;
  if (shortfall <= 0n) return deductions;

  const given = new Map<string, bigint>();
  for (const line of [...deductions].reverse()) {
    if (shortfall <= 0n) break;
    if (line.deductionSource !== 'loan_advance') continue;
    const back = min(line.amount.amountMinor, shortfall);
    given.set(line.deductionLineId, back);
    shortfall -= back;
  }

  return deductions.flatMap((line) => {
    const back = given.get(line.deductionLineId);
    if (back === undefined) return [line];
    const left = line.amount.amountMinor - back;
    if (left <= 0n) return [];
    return [
      {
        ...line,
        amount: { ...line.amount, amountMinor: left },
        calculationReason: 'loan_reduced_to_net_pay',
      },
    ];
  });
};
