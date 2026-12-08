import type { LoanRepayment, LoanRepaymentStore, LoansOnRun } from './loan-repayment-port.js';
import type { Tables } from './in-memory-tables.js';

/** The in-memory twin of `loan-repayments.query.ts`. */
export const inMemoryLoanRepayments = (tables: Tables): LoanRepaymentStore => ({
  repaymentsFor: (_transaction, loanIds) => Promise.resolve(repaymentsOf(tables, loanIds)),
  movedSinceCapture: (_transaction, runId) => Promise.resolve(movedOf(tables, runId)),
  loansOnRun: (_transaction, runId) => Promise.resolve(onRunOf(tables, runId)),
});

const repaymentsOf = (
  tables: Tables,
  loanIds: readonly string[],
  exceptRun?: string,
): readonly LoanRepayment[] =>
  tables.deductions.flatMap((held) => {
    const loanId = held.line.sourceReference;
    const isLoan =
      held.finalized &&
      held.runId !== exceptRun &&
      held.line.deductionSource === 'loan_advance' &&
      held.line.amount.amountMinor > 0n &&
      loanId !== undefined &&
      loanIds.includes(loanId);
    return isLoan ? countedIn(tables, held.runId, loanId, held.line.amount) : [];
  });

/** The repayment, when its run is finalized and not reversed. */
const countedIn = (
  tables: Tables,
  runId: string,
  loanId: string,
  amount: {
    readonly amountMinor: bigint;
    readonly currencyCode: string;
    readonly currencyExponent: number;
  },
): readonly LoanRepayment[] => {
  const run = tables.runs.get(runId);
  const period = run === undefined ? undefined : tables.periods.get(run.payrollPeriodId);
  if (run?.finalizedAt === undefined || run.reversedAt !== undefined || period === undefined) {
    return [];
  }
  return [
    {
      loanId,
      payrollRunId: runId,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      amountMinor: amount.amountMinor,
      currencyCode: amount.currencyCode,
      currencyExponent: amount.currencyExponent,
      finalizedAt: run.finalizedAt,
    },
  ];
};

const movedOf = (tables: Tables, runId: string): readonly string[] => {
  const moved = new Set<string>();
  for (const held of tables.deductions) {
    const loan = held.line.detail.loan;
    if (held.runId !== runId || loan === undefined) continue;
    const now = repaymentsOf(tables, [loan.loanId], runId).reduce(
      (total, repayment) => total + repayment.amountMinor,
      0n,
    );
    if (now !== BigInt(loan.repaidBeforeMinor)) moved.add(loan.loanId);
  }
  return [...moved].sort();
};

const onRunOf = (tables: Tables, runId: string): LoansOnRun => {
  const run = tables.runs.get(runId);
  const period = run === undefined ? undefined : tables.periods.get(run.payrollPeriodId);
  const seen = new Map<string, string>();
  for (const held of tables.deductions) {
    const loan = held.line.detail.loan;
    if (held.runId === runId && loan !== undefined && held.line.amount.amountMinor > 0n) {
      seen.set(loan.loanId, held.line.employmentId);
    }
  }
  return {
    period: { periodStart: period?.periodStart ?? '', periodEnd: period?.periodEnd ?? '' },
    loans: [...seen].sort().map(([loanId, employmentId]) => ({ loanId, employmentId })),
  };
};
