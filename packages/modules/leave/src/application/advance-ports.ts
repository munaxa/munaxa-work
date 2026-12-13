import type { Transaction } from '@work/kernel';

import type { AdvanceState } from '../domain/advance.js';
import type { PersonalDaysState } from '../domain/personal-days.js';
import type { StepTimeLimitStore } from './step-time-limit-ports.js';

/** Days HR opened ahead for one person and leave type (`advance.ts`). One open row at most. */
export interface AdvanceStore {
  /**
   * The open row for this person and type. With `today` (an ISO date) only one that still counts
   * (`advanceLive`); without it, also one past its end, so opening again or closing can retire it.
   */
  current(
    transaction: Transaction,
    employmentId: string,
    leaveTypeId: string,
    today?: string,
  ): Promise<AdvanceState | undefined>;
  /** Every allowance that still counts on `today`, optionally for one person. */
  open(
    transaction: Transaction,
    today: string,
    employmentId?: string,
  ): Promise<readonly AdvanceState[]>;
  insert(transaction: Transaction, state: AdvanceState): Promise<void>;
  /** Ends an allowance. The row stays, soft-deleted, as the record of who opened what. */
  close(transaction: Transaction, id: string, at: Date): Promise<void>;
}

/** One person's own yearly days of a leave type (`personal-days.ts`). One open row at most. */
export interface PersonalDaysStore {
  current(
    transaction: Transaction,
    employmentId: string,
    leaveTypeId: string,
  ): Promise<PersonalDaysState | undefined>;
  /** Every open row for one person. */
  forEmployment(
    transaction: Transaction,
    employmentId: string,
  ): Promise<readonly PersonalDaysState[]>;
  insert(transaction: Transaction, state: PersonalDaysState): Promise<void>;
  /** Ends a row. It stays, soft-deleted, as the record of who set what. */
  close(transaction: Transaction, id: string, at: Date): Promise<void>;
}

/** What HR sets for one person outside the rules: days ahead, and their own yearly days. */
export interface AllowanceStores {
  readonly advances: AdvanceStore;
  readonly personalDays: PersonalDaysStore;
  /** Each flow's step time limit (owner, 13 Dec 2026). */
  readonly stepTimeLimits: StepTimeLimitStore;
}
