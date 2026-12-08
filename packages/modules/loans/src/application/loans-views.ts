import { positionOf, type LoanRecord, type Money, type Repayment } from '../domain/loan.js';
import type { LoanView, MoneyView } from '../contracts/views.js';

const moneyView = (amountMinor: bigint, currency: Omit<Money, 'amountMinor'>): MoneyView => ({
  amountMinor: amountMinor.toString(),
  currencyCode: currency.currencyCode,
  currencyExponent: currency.currencyExponent,
});

/** A loan as the screens show it. `repayments` undefined: Payroll could not be asked. */
export const loanView = (
  loan: LoanRecord,
  repayments: readonly Repayment[] | undefined,
): LoanView => {
  const currency = loan.amount;
  const base = {
    loanId: loan.loanId,
    employmentId: loan.employmentId,
    kind: loan.kind,
    amount: moneyView(loan.amount.amountMinor, currency),
    instalmentCount: loan.instalmentCount,
    instalment: moneyView(loan.instalmentMinor, currency),
    firstPeriod: loan.firstPeriod,
    ...(loan.note === undefined ? {} : { note: loan.note }),
    state: loan.state,
    recordedAt: loan.recordedAt.toISOString(),
    ...(loan.cancelledAt === undefined ? {} : { cancelledAt: loan.cancelledAt.toISOString() }),
    ...(loan.cancelReason === undefined ? {} : { cancelReason: loan.cancelReason }),
    version: loan.version,
  };
  if (repayments === undefined) {
    return { ...base, repaymentsKnown: false, repayments: [], upcoming: [] };
  }
  const position = positionOf(loan, repayments);
  return {
    ...base,
    repaymentsKnown: true,
    repaid: moneyView(position.repaidMinor, currency),
    remaining: moneyView(position.remainingMinor, currency),
    repayments: repayments.map((repayment) => ({
      period: repayment.periodStart.slice(0, 7),
      amount: moneyView(repayment.amountMinor, currency),
    })),
    upcoming: position.upcoming.map((line) => ({
      period: line.period,
      amount: moneyView(line.amountMinor, currency),
    })),
  };
};

/** Views for a page of loans, with one ask of Payroll for all of them. */
export const loanViews = async (
  loans: readonly LoanRecord[],
  ask: (
    loanIds: readonly string[],
  ) => Promise<ReadonlyMap<string, readonly Repayment[]> | undefined>,
): Promise<readonly LoanView[]> => {
  if (loans.length === 0) return [];
  const repaid = await ask(loans.map((loan) => loan.loanId));
  return loans.map((loan) =>
    loanView(loan, repaid === undefined ? undefined : (repaid.get(loan.loanId) ?? [])),
  );
};
