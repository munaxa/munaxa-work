import type { Transaction } from '@work/kernel';

import type { PayrollRejection } from '../domain/payroll-rejection.js';
import type { PayrollDependencies } from './payroll-dependencies.js';
import { providentFactsFor } from './provident-facts.js';

/**
 * Re-checked when a run is finalized (security review L-2, 12 Dec 2026): the provident fund's terms
 * or somebody's membership changed after the run was calculated, so finalizing would take the
 * share under terms that no longer apply. Read under the finalize lock, like the loan re-checks;
 * recalculating picks up the change.
 */
export const providentFundChanged = async (
  dependencies: PayrollDependencies,
  transaction: Transaction,
  payrollRunId: string,
  period: { readonly periodStart: string; readonly periodEnd: string },
): Promise<PayrollRejection | undefined> => {
  const store = dependencies.stores.providentFunds;
  const snapshots = await dependencies.stores.snapshots.forRun(transaction, payrollRunId);
  const employmentIds = snapshots.map((snapshot) => snapshot.employmentId);
  const [terms, histories] = await Promise.all([
    store.fundHistory(transaction),
    store.membershipHistory(transaction, employmentIds),
  ]);
  const now = providentFactsFor(terms, histories, period);
  const changed = snapshots
    .filter((snapshot) => {
      const then = snapshot.provident;
      const current = now.get(snapshot.employmentId);
      return (
        then?.fundVersion !== current?.fundVersion || then?.memberVersion !== current?.memberVersion
      );
    })
    .map((snapshot) => snapshot.employmentId);
  if (changed.length === 0) return undefined;
  return {
    reason: 'provident_fund_changed',
    messageKey: 'payroll.rejection.provident_fund_changed',
    detail: { employmentIds: changed.slice(0, 20).join(',') },
  };
};
