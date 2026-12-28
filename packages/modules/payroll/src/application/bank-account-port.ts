import type { Transaction } from '@work/kernel';

/**
 * An employee's bank account for salary transfers (ADR-0096, 8 Dec 2026). Every change is a new
 * version; none is edited or removed, so who changed an account and when stays on record.
 */
export interface BankAccountRecord {
  readonly employmentId: string;
  readonly accountVersion: number;
  readonly iban: string;
  readonly accountHolder: string;
  readonly bankName?: string;
  /** The branch and the bank's own account number (owner, 28 Dec 2026). Optional. */
  readonly branchName?: string;
  readonly accountNumber?: string;
  readonly recordedAt: Date;
  readonly recordedBy: string;
}

export interface BankAccountStore {
  current(transaction: Transaction, employmentId: string): Promise<BankAccountRecord | undefined>;
  /** The latest version for each of these employments, in one statement. */
  currentFor(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, BankAccountRecord>>;
  /** Every version, newest first. */
  history(transaction: Transaction, employmentId: string): Promise<readonly BankAccountRecord[]>;
  /** `false` when that version exists already: somebody else saved first. */
  append(transaction: Transaction, record: BankAccountRecord): Promise<boolean>;
}
