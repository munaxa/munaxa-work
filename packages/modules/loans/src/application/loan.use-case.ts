import { success, uuidV7, type Command, type CommandHandler } from '@work/kernel';

import { checkedTerms, MAX_NOTE } from '../domain/loan.js';
import { conflicted, currentActor, notFound, refusedBy } from './loans-context.js';
import { LoansPermissions } from './loans-permissions.js';
import type { LoansDependencies } from './loans-dependencies.js';

/**
 * Recording a loan or advance, and cancelling one recorded by mistake (owner, 8 Dec 2026).
 *
 * HR records; the employee does not apply and there is no guarantor (the owner's choice). The
 * terms never change afterwards. A loan can be cancelled only while Payroll has taken nothing for
 * it: once an instalment was deducted the loan is part of the pay record, and it ends by being
 * repaid.
 */

export interface RecordLoan extends Command {
  readonly commandName: 'loans.record-loan';
  readonly employmentId: string;
  readonly kind: string;
  readonly currencyCode: string;
  /** A decimal amount, as typed: `"1500"` or `"1500.250"`. */
  readonly amount: string;
  readonly instalmentCount: number;
  /** `YYYY-MM`: the first pay month an instalment is taken. */
  readonly firstPeriod: string;
  readonly note?: string;
}

export interface CancelLoan extends Command {
  readonly commandName: 'loans.cancel-loan';
  readonly loanId: string;
  readonly reason: string;
  readonly expectedVersion: number;
}

export const recordLoanHandler = (
  dependencies: LoansDependencies,
): CommandHandler<RecordLoan, { readonly loanId: string }> => ({
  commandName: 'loans.record-loan',
  permission: LoansPermissions.manage,

  validate: (command) => [
    ...(typeof command.employmentId === 'string' && UUID.test(command.employmentId)
      ? []
      : [{ field: 'employmentId', message: 'an employment id' }]),
    ...(typeof command.amount === 'string'
      ? []
      : [{ field: 'amount', message: 'a decimal amount' }]),
    ...(typeof command.kind === 'string' && typeof command.currencyCode === 'string'
      ? []
      : [{ field: 'kind', message: 'loan or advance, and a currency code' }]),
    ...(typeof command.firstPeriod === 'string'
      ? []
      : [{ field: 'firstPeriod', message: 'a month, YYYY-MM' }]),
  ],

  handle: async (command) => {
    const terms = checkedTerms({
      kind: command.kind,
      currencyCode: command.currencyCode,
      amount: command.amount,
      instalmentCount: Number(command.instalmentCount),
      firstPeriod: command.firstPeriod,
      ...(typeof command.note === 'string' ? { note: command.note } : {}),
    });
    if (!terms.ok) return refusedBy(terms.reason);
    if (!(await dependencies.employments.exists(command.employmentId))) {
      return refusedBy('loan_employment_unknown');
    }

    const loanId = uuidV7();
    await dependencies.unitOfWork.execute((transaction) =>
      dependencies.loans.insert(transaction, {
        loanId,
        employmentId: command.employmentId,
        ...terms.value,
        state: 'active',
        recordedAt: dependencies.clock.now(),
        recordedBy: currentActor(),
        version: 1,
      }),
    );
    return success({ loanId });
  },
});

export const cancelLoanHandler = (
  dependencies: LoansDependencies,
): CommandHandler<CancelLoan, { readonly cancelled: true }> => ({
  commandName: 'loans.cancel-loan',
  permission: LoansPermissions.manage,

  validate: (command) => [
    ...(typeof command.loanId === 'string' && UUID.test(command.loanId)
      ? []
      : [{ field: 'loanId', message: 'a loan id' }]),
    ...(typeof command.reason === 'string' &&
    command.reason.trim() !== '' &&
    command.reason.length <= MAX_NOTE
      ? []
      : [{ field: 'reason', message: 'why, in at most 300 characters' }]),
    ...(Number.isInteger(command.expectedVersion)
      ? []
      : [{ field: 'expectedVersion', message: 'the version you saw' }]),
  ],

  // One transaction holding Payroll's finalize lock (security review L-1): a finalize already
  // running commits first and its repayment is seen here; one starting later waits, then finds
  // the loan cancelled and stops.
  handle: (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      await dependencies.loans.holdFinalizeLock(transaction);
      const loan = await dependencies.loans.byId(transaction, command.loanId);
      if (loan === undefined) return notFound();
      if (loan.state === 'cancelled') return refusedBy('loan_already_cancelled');
      if (loan.version !== command.expectedVersion) return conflicted('loan_changed');

      const repaid = await dependencies.repayments.repaymentsFor([loan.loanId]);
      if (repaid === undefined) return refusedBy('loan_repayments_unknown');
      if ((repaid.get(loan.loanId) ?? []).length > 0) return refusedBy('loan_has_repayments');

      const changed = await dependencies.loans.cancel(transaction, loan, {
        at: dependencies.clock.now(),
        by: currentActor(),
        reason: command.reason.trim(),
      });
      return changed ? success({ cancelled: true as const }) : conflicted('loan_changed');
    }),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
