import type { LoanRecord } from '../domain/loan.js';
import type { LoanStore } from './loans-ports.js';

/** The loans table in memory, for the behaviour suites. Same contract as the repository. */
export const inMemoryLoanStore = (): LoanStore & { readonly rows: Map<string, LoanRecord> } => {
  const rows = new Map<string, LoanRecord>();
  const sorted = (): LoanRecord[] =>
    [...rows.values()].sort(
      (left, right) =>
        right.recordedAt.getTime() - left.recordedAt.getTime() ||
        right.loanId.localeCompare(left.loanId),
    );

  return {
    rows,
    insert: (_transaction, loan) => {
      rows.set(loan.loanId, loan);
      return Promise.resolve();
    },
    byId: (_transaction, loanId) => Promise.resolve(rows.get(loanId)),
    holdFinalizeLock: () => Promise.resolve(),
    cancel: (_transaction, loan, cancellation) => {
      const held = rows.get(loan.loanId);
      if (held?.version !== loan.version || held.state !== 'active') return Promise.resolve(false);
      rows.set(loan.loanId, {
        ...held,
        state: 'cancelled',
        cancelledAt: cancellation.at,
        cancelledBy: cancellation.by,
        cancelReason: cancellation.reason,
        version: held.version + 1,
      });
      return Promise.resolve(true);
    },
    page: (_transaction, filter, page) => {
      const all = sorted().filter(
        (loan) =>
          (filter.employmentId === undefined || loan.employmentId === filter.employmentId) &&
          (filter.state === undefined || loan.state === filter.state),
      );
      return Promise.resolve({
        items: all.slice(page.offset, page.offset + page.limit),
        total: all.length,
      });
    },
    activeFor: (_transaction, employmentIds, month) =>
      Promise.resolve(
        sorted().filter(
          (loan) =>
            loan.state === 'active' &&
            employmentIds.includes(loan.employmentId) &&
            loan.firstPeriod <= month,
        ),
      ),
  };
};
