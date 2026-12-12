import type { Transaction } from '@work/kernel';

import type { ProvidentFundBase } from '../domain/payroll-vocabulary.js';

/**
 * The company provident fund (ADR-0100, owner 12 Dec 2026). Both tables are append-only: a change
 * is a new version, so the terms a past payslip was calculated from stay on record.
 */

/** The fund's terms from a date: the employee's and the company's percentage and their base. */
export interface ProvidentFundRecord {
  readonly fundVersion: number;
  readonly employeeBasisPoints: number;
  readonly employerBasisPoints: number;
  readonly base: ProvidentFundBase;
  readonly effectiveFrom: string;
  readonly recordedAt: Date;
  readonly recordedBy: string;
}

/** One employee in the fund, from a date and, once they leave it, to a date. */
export interface ProvidentMemberRecord {
  readonly employmentId: string;
  readonly memberVersion: number;
  readonly joinedOn: string;
  readonly leftOn?: string;
  readonly recordedAt: Date;
  readonly recordedBy: string;
}

export interface ProvidentFundStore {
  /** Every version of the fund's terms, newest first. */
  fundHistory(transaction: Transaction): Promise<readonly ProvidentFundRecord[]>;
  /** `false` when that version exists already: somebody else saved first. */
  appendFund(transaction: Transaction, record: ProvidentFundRecord): Promise<boolean>;
  /** The latest membership version of each of these employments, in one statement. */
  membersFor(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, ProvidentMemberRecord>>;
  /** Every membership version of each of these employments, newest first (security review L-3). */
  membershipHistory(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly ProvidentMemberRecord[]>>;
  /** Every current membership (latest version per employment), at most `limit`. */
  members(transaction: Transaction, limit: number): Promise<readonly ProvidentMemberRecord[]>;
  /** Every membership version recorded, newest first, at most `limit` (the pay audit). */
  memberChanges(transaction: Transaction, limit: number): Promise<readonly ProvidentMemberRecord[]>;
  appendMember(transaction: Transaction, record: ProvidentMemberRecord): Promise<boolean>;
}
