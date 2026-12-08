import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type ValidationFailure,
} from '@work/kernel';

import type { BankAccountView } from '../contracts/views.js';
import { checkedIban, IBAN_MAX_LENGTH } from '../domain/iban.js';
import type { BankAccountRecord } from './bank-account-port.js';
import { conflicted, currentActor, notFound } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

export type { BankAccountRecord, BankAccountStore } from './bank-account-port.js';

/**
 * An employee's bank account for the salary transfer list (ADR-0096, 8 Dec 2026).
 *
 * Recorded and read with `payroll.manage`, by whoever prepares payroll, and so behind the salary
 * viewer rule like the rest of Payroll. The transfer list itself is `payroll.payment`, the
 * approver's side: the person who changes an account is not the one who releases the money, and
 * the list says which accounts changed since the last paid run.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME = 140;

export interface RecordBankAccount extends Command {
  readonly commandName: 'payroll.record-bank-account';
  readonly employmentId: string;
  readonly iban: string;
  readonly accountHolder: string;
  readonly bankName?: string;
  /** The version the caller last read; absent when recording the first one. */
  readonly expectedVersion?: number;
}

export interface ReadBankAccount extends Query {
  readonly queryName: 'payroll.bank-account';
  readonly employmentId: string;
}

const hasControl = (text: string): boolean =>
  [...text].some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });

const nameProblem = (value: unknown, required: boolean): string | undefined => {
  if (value === undefined || value === null || value === '') {
    return required ? 'required' : undefined;
  }
  if (typeof value !== 'string') return 'text';
  const trimmed = value.trim();
  if (trimmed === '') return required ? 'required' : 'text';
  return trimmed.length > MAX_NAME || hasControl(trimmed)
    ? `at most ${String(MAX_NAME)} characters`
    : undefined;
};

const ibanFailure = (iban: unknown): ValidationFailure | undefined => {
  if (typeof iban !== 'string' || iban.length > IBAN_MAX_LENGTH * 2) {
    return { field: 'iban', message: 'iban_shape' };
  }
  const checked = checkedIban(iban);
  return checked.ok ? undefined : { field: 'iban', message: checked.problem };
};

const failuresOf = (command: RecordBankAccount): ValidationFailure[] => {
  const holder = nameProblem(command.accountHolder, true);
  const bank = nameProblem(command.bankName, false);
  const failures: (ValidationFailure | undefined)[] = [
    typeof command.employmentId === 'string' && UUID.test(command.employmentId)
      ? undefined
      : { field: 'employmentId', message: 'an employment id' },
    ibanFailure(command.iban),
    holder === undefined ? undefined : { field: 'accountHolder', message: holder },
    bank === undefined ? undefined : { field: 'bankName', message: bank },
    command.expectedVersion === undefined || Number.isInteger(command.expectedVersion)
      ? undefined
      : { field: 'expectedVersion', message: 'the version you saw' },
  ];
  return failures.filter((failure): failure is ValidationFailure => failure !== undefined);
};

/** The next version, from a command `validate` already passed. */
const nextVersion = (
  command: RecordBankAccount,
  current: BankAccountRecord | undefined,
  at: Date,
): BankAccountRecord => {
  const checked = checkedIban(command.iban);
  const bankName = command.bankName?.trim() ?? '';
  return {
    employmentId: command.employmentId,
    accountVersion: (current?.accountVersion ?? 0) + 1,
    iban: checked.ok ? checked.iban : command.iban,
    accountHolder: command.accountHolder.trim(),
    ...(bankName === '' ? {} : { bankName }),
    recordedAt: at,
    recordedBy: currentActor(),
  };
};

export const recordBankAccountHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<RecordBankAccount, { readonly accountVersion: number }> => ({
  commandName: 'payroll.record-bank-account',
  permission: PayrollPermissions.manage,
  validate: failuresOf,

  handle: (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const store = dependencies.stores.bankAccounts;
      const current = await store.current(transaction, command.employmentId);
      if ((current?.accountVersion ?? 0) !== (command.expectedVersion ?? 0)) {
        return conflicted<{ readonly accountVersion: number }>('concurrent_modification');
      }
      const record = nextVersion(command, current, dependencies.clock.now());
      if (!(await store.append(transaction, record))) {
        return conflicted<{ readonly accountVersion: number }>('concurrent_modification');
      }
      return success({ accountVersion: record.accountVersion });
    }),
});

const viewOf = (record: BankAccountRecord) => ({
  accountVersion: record.accountVersion,
  iban: record.iban,
  accountHolder: record.accountHolder,
  ...(record.bankName === undefined ? {} : { bankName: record.bankName }),
  recordedAt: record.recordedAt.toISOString(),
  recordedBy: record.recordedBy,
});

export const readBankAccountHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadBankAccount, BankAccountView> => ({
  queryName: 'payroll.bank-account',
  permission: PayrollPermissions.manage,

  handle: (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      if (typeof query.employmentId !== 'string' || !UUID.test(query.employmentId)) {
        return notFound<BankAccountView>('bank_account');
      }
      const history = await dependencies.stores.bankAccounts.history(
        transaction,
        query.employmentId,
      );
      const [latest, ...earlier] = history;
      if (latest === undefined) return notFound<BankAccountView>('bank_account');
      return success({
        employmentId: query.employmentId,
        ...viewOf(latest),
        earlier: earlier.map(viewOf),
      });
    }),
});
