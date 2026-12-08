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
