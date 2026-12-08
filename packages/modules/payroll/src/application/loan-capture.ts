import type { Transaction } from '@work/kernel';

import type { EmploymentSnapshot, LoanFacts } from '../domain/payroll-snapshot.js';
import type { SourceAnswer } from './cross-module-ports.js';
import type { LoanTerms } from './loan-source-port.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

export type OwedLoans = { readonly known: false } | ReadonlyMap<string, readonly LoanFacts[]>;

/**
 * What each employment still owes on its loans, from Loans' terms and Payroll's own finalized
 * repayments, read in the run's transaction. A read-only preview has none, so it takes no loan.
 */
export const owedLoans = async (
  dependencies: PayrollDependencies,
  terms: SourceAnswer<readonly LoanTerms[]>,
  transaction: Transaction | undefined,
): Promise<OwedLoans> => {
  if (!terms.known) return { known: false };
  const all = [...terms.facts.values()].flat();
  if (transaction === undefined || all.length === 0) return new Map();
  const repayments = await dependencies.stores.loanRepayments.repaymentsFor(
    transaction,
    all.map((loan) => loan.loanId),
  );
  const repaid = new Map<string, bigint>();
  for (const repayment of repayments) {
    repaid.set(repayment.loanId, (repaid.get(repayment.loanId) ?? 0n) + repayment.amountMinor);
  }
  const out = new Map<string, LoanFacts[]>();
  for (const loan of all) {
    const taken = repaid.get(loan.loanId) ?? 0n;
    const remaining = BigInt(loan.amountMinor) - taken;
    if (remaining <= 0n) continue;
    out.set(loan.employmentId, [
      ...(out.get(loan.employmentId) ?? []),
      {
        loanId: loan.loanId,
        kind: loan.kind,
        currencyCode: loan.currencyCode,
        currencyExponent: loan.currencyExponent,
        instalmentMinor: loan.instalmentMinor,
        repaidMinor: taken.toString(),
        remainingMinor: remaining.toString(),
      },
    ]);
  }
  return out;
};

export const loansFor = (
  loans: OwedLoans,
  employmentId: string,
): Pick<EmploymentSnapshot, 'loans' | 'loansUnknown'> => {
  if ('known' in loans) return { loansUnknown: true };
  const owed = loans.get(employmentId);
  return owed === undefined ? {} : { loans: owed };
};
