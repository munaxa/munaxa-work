import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type ValidationFailure,
} from '@work/kernel';

import type { BankAccountView } from '../contracts/views.js';
import { checkedIban, IBAN_MAX_LENGTH, payeeNameProblem } from '../domain/iban.js';
import type { BankAccountRecord } from './bank-account-port.js';
import { conflicted, currentActor, notFound } from './payroll-context.js';
import { noPayrollAudience } from './payroll-audience-port.js';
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
  readonly branchName?: string;
  readonly accountNumber?: string;
  /** The version the caller last read; absent when recording the first one. */
  readonly expectedVersion?: number;
}

export interface ReadBankAccount extends Query {
  readonly queryName: 'payroll.bank-account';
  readonly employmentId: string;
}

const nameProblem = (value: unknown, required: boolean): string | undefined => {
  if (value === undefined || value === null || value === '') {
    return required ? 'required' : undefined;
  }
  if (typeof value !== 'string') return 'text';
  const trimmed = value.trim();
  if (trimmed === '') return required ? 'required' : 'text';
  if (trimmed.length > MAX_NAME) return `at most ${String(MAX_NAME)} characters`;
  return payeeNameProblem(value);
};

const ibanFailure = (iban: unknown): ValidationFailure | undefined => {
  if (typeof iban !== 'string' || iban.length > IBAN_MAX_LENGTH * 2) {
    return { field: 'iban', message: 'iban_shape' };
  }
  const checked = checkedIban(iban);
  return checked.ok ? undefined : { field: 'iban', message: checked.problem };
};

/** The bank's own account number: letters, digits, spaces, dots, slashes and dashes. */
const ACCOUNT_NUMBER = /^[A-Za-z0-9][A-Za-z0-9 ./-]{0,39}$/u;

const accountNumberProblem = (value: unknown): string | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  return typeof value === 'string' && ACCOUNT_NUMBER.test(value.trim())
    ? undefined
    : 'account_number_shape';
};

const failuresOf = (command: RecordBankAccount): ValidationFailure[] => {
  const holder = nameProblem(command.accountHolder, true);
  const bank = nameProblem(command.bankName, false);
  const branch = nameProblem(command.branchName, false);
  const number = accountNumberProblem(command.accountNumber);
  const failures: (ValidationFailure | undefined)[] = [
    typeof command.employmentId === 'string' && UUID.test(command.employmentId)
      ? undefined
      : { field: 'employmentId', message: 'an employment id' },
    ibanFailure(command.iban),
    holder === undefined ? undefined : { field: 'accountHolder', message: holder },
    bank === undefined ? undefined : { field: 'bankName', message: bank },
    branch === undefined ? undefined : { field: 'branchName', message: branch },
    number === undefined ? undefined : { field: 'accountNumber', message: number },
    command.expectedVersion === undefined || Number.isInteger(command.expectedVersion)
      ? undefined
      : { field: 'expectedVersion', message: 'the version you saw' },
  ];
  return failures.filter((failure): failure is ValidationFailure => failure !== undefined);
};

/** The bank name, branch and account number that were given, trimmed; blanks left out. */
const optionalTexts = (
  command: RecordBankAccount,
): Pick<BankAccountRecord, 'bankName' | 'branchName' | 'accountNumber'> => {
  const texts: Record<string, string> = {};
  for (const key of ['bankName', 'branchName', 'accountNumber'] as const) {
    const value = command[key]?.trim() ?? '';
    if (value !== '') texts[key] = value;
  }
  return texts;
};

/** The next version, from a command `validate` already passed. */
const nextVersion = (
  command: RecordBankAccount,
  current: BankAccountRecord | undefined,
  at: Date,
): BankAccountRecord => {
  const checked = checkedIban(command.iban);
  return {
    employmentId: command.employmentId,
    accountVersion: (current?.accountVersion ?? 0) + 1,
    iban: checked.ok ? checked.iban : command.iban,
    accountHolder: command.accountHolder.trim(),
    ...optionalTexts(command),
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
  ...(record.branchName === undefined ? {} : { branchName: record.branchName }),
  ...(record.accountNumber === undefined ? {} : { accountNumber: record.accountNumber }),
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

export interface ReadMyBankAccount extends Query {
  readonly queryName: 'payroll.my-bank-account';
}

/** What the employee reads of their own account in the Work app (owner, 28 Dec 2026). */
export interface OwnBankAccountView {
  /** False when HR has recorded no account, or this sign-in has no employment. */
  readonly recorded: boolean;
  readonly iban?: string;
  readonly accountHolder?: string;
  readonly bankName?: string;
  readonly branchName?: string;
  readonly accountNumber?: string;
}

/**
 * My own bank account, read only, in the Work app's "My profile" (owner, 28 Dec 2026). No query
 * here takes an employment: whose account it is comes from the audience port, which resolves the
 * authenticated membership to its primary employment on the server. Only the current version, and
 * never who recorded it: what the employee needs is to check where their salary goes.
 */
export const readMyBankAccountHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadMyBankAccount, OwnBankAccountView> => ({
  queryName: 'payroll.my-bank-account',
  permission: PayrollPermissions.readOwn,

  handle: async () => {
    const employmentId = await (dependencies.audience ?? noPayrollAudience).ownEmployment();

    if (employmentId === undefined) return success({ recorded: false });

    return dependencies.unitOfWork.execute(async (transaction) => {
      const current = await dependencies.stores.bankAccounts.current(transaction, employmentId);

      if (current === undefined) return success({ recorded: false });
      return success({
        recorded: true,
        iban: current.iban,
        accountHolder: current.accountHolder,
        ...(current.bankName === undefined ? {} : { bankName: current.bankName }),
        ...(current.branchName === undefined ? {} : { branchName: current.branchName }),
        ...(current.accountNumber === undefined ? {} : { accountNumber: current.accountNumber }),
      });
    });
  },
});
