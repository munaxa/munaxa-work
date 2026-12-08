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

/** Both re-checks, in order: the first takes the tenant's finalize lock. */
export const finalizeRechecks = async (
  dependencies: PayrollDependencies,
  transaction: Transaction,
  payrollRunId: string,
): Promise<PayrollRejection | undefined> =>
  (await overtimePaidElsewhere(dependencies, transaction, payrollRunId)) ??
  loansMovedElsewhere(dependencies, transaction, payrollRunId);
