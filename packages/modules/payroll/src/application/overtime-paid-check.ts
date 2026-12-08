import type { Transaction } from '@work/kernel';

import type { PayrollRejection } from '../domain/payroll-rejection.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

/**
 * Re-checked when a run is finalized (security review N-2, 8 Dec 2026): another run finalized
 * since this one was calculated may already have paid one of its overtime claims. Recalculating
 * leaves the claim out; finalizing as it stands would pay it twice, so it is refused.
 */
export const overtimePaidElsewhere = async (
  dependencies: PayrollDependencies,
  transaction: Transaction,
  payrollRunId: string,
): Promise<PayrollRejection | undefined> => {
  const claimIds = await dependencies.stores.earnings.claimsPaidElsewhere(
    transaction,
    payrollRunId,
  );
  if (claimIds.length === 0) return undefined;
  return {
    reason: 'overtime_already_paid',
    messageKey: 'payroll.rejection.overtime_already_paid',
    detail: { claimIds: claimIds.join(',') },
  };
};

/**
 * The same guard for loans (8 Dec 2026): a run finalized since this one was captured took a loan
 * instalment this run did not know about, so this run could take more than is owed. Recalculating
 * reads the new balance.
 */
export const loansMovedElsewhere = async (
  dependencies: PayrollDependencies,
  transaction: Transaction,
  payrollRunId: string,
): Promise<PayrollRejection | undefined> => {
  const loanIds = await dependencies.stores.loanRepayments.movedSinceCapture(
    transaction,
    payrollRunId,
  );
  if (loanIds.length === 0) return undefined;
  return {
    reason: 'loan_repayments_changed',
    messageKey: 'payroll.rejection.loan_repayments_changed',
    detail: { loanIds: loanIds.join(',') },
  };
};

/**
 * A loan this run takes an instalment for that HR cancelled after the run was calculated (security
 * review L-1, 8 Dec 2026). Loans is asked again, under the finalize lock that a cancellation also
 * takes, so the two cannot cross. If Loans cannot answer, the run is not finalized either.
 */
export const loansNoLongerActive = async (
  dependencies: PayrollDependencies,
  transaction: Transaction,
  payrollRunId: string,
): Promise<PayrollRejection | undefined> => {
  const onRun = await dependencies.stores.loanRepayments.loansOnRun(transaction, payrollRunId);
  if (onRun.loans.length === 0 || dependencies.loans === undefined) return undefined;
  const employments = [...new Set(onRun.loans.map((loan) => loan.employmentId))];
  const terms = await dependencies.loans.termsFor(employments, onRun.period);
  if (!terms.known) {
    return { reason: 'loans_unavailable', messageKey: 'payroll.rejection.loans_unavailable' };
  }
  const active = new Set([...terms.facts.values()].flat().map((loan) => loan.loanId));
  const gone = onRun.loans.filter((loan) => !active.has(loan.loanId)).map((loan) => loan.loanId);
  if (gone.length === 0) return undefined;
  return {
    reason: 'loan_cancelled',
    messageKey: 'payroll.rejection.loan_cancelled',
    detail: { loanIds: gone.join(',') },
  };
};

/** Every re-check, in order: the first takes the tenant's finalize lock. */
export const finalizeRechecks = async (
  dependencies: PayrollDependencies,
  transaction: Transaction,
  payrollRunId: string,
): Promise<PayrollRejection | undefined> =>
  (await overtimePaidElsewhere(dependencies, transaction, payrollRunId)) ??
  (await loansMovedElsewhere(dependencies, transaction, payrollRunId)) ??
  loansNoLongerActive(dependencies, transaction, payrollRunId);
