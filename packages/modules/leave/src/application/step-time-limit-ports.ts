import type { Transaction } from '@work/kernel';

/** Each approval flow's step time limit (owner, 13 Dec 2026): the store and its vocabulary. */

export const STEP_TIME_LIMIT_SUBJECTS = ['leave_type', 'claim_type'] as const;
export type StepTimeLimitSubject = (typeof STEP_TIME_LIMIT_SUBJECTS)[number];

/** A year, in hours. A longer target is not one anybody would act on. */
export const MAX_STEP_TIME_LIMIT_HOURS = 8760;

export interface StepTimeLimitState {
  readonly id: string;
  readonly tenantId: string;
  readonly subjectKind: StepTimeLimitSubject;
  readonly subjectId: string;
  readonly hours: number;
  readonly version: number;
}

export interface StepTimeLimitStore {
  /** Every limit the company set, both kinds. Bounded by the number of leave and claim types. */
  all(transaction: Transaction): Promise<readonly StepTimeLimitState[]>;
  /** Sets or changes one flow's limit; one live row per flow. */
  put(transaction: Transaction, state: Omit<StepTimeLimitState, 'id' | 'version'>): Promise<void>;
  /** Removes one flow's limit. The row stays, soft-deleted, as the record of who set what. */
  clear(
    transaction: Transaction,
    subjectKind: StepTimeLimitSubject,
    subjectId: string,
  ): Promise<void>;
}
