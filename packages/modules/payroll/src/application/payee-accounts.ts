import type { Transaction } from '@work/kernel';

import type { PaymentInstruction } from '../domain/payroll-outputs.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

/**
 * The payment instructions with each employee's bank account as payroll holds it at this moment
 * (ADR-0096): read once, in the finalize transaction, so the run's transfer list never changes
 * after it. Somebody with no account recorded gets none, and the list shows them as missing.
 */
export const withPayees = async (
  dependencies: PayrollDependencies,
  transaction: Transaction,
  payments: readonly PaymentInstruction[],
): Promise<readonly PaymentInstruction[]> => {
  const accounts = await dependencies.stores.bankAccounts.currentFor(
    transaction,
    payments.map((payment) => payment.employmentId),
  );
  return payments.map((payment) => {
    const account = accounts.get(payment.employmentId);
    return account === undefined
      ? payment
      : {
          ...payment,
          payeeAccountRef: account.iban,
          payeeAccountHolder: account.accountHolder,
          payeeAccountRecordedBy: account.recordedBy,
          payeeAccountRecordedAt: account.recordedAt,
        };
  });
};
