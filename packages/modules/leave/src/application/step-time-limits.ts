import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type Transaction,
} from '@work/kernel';

import { currentTenant, notFound } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * How long each approval step of a leave type or a claim type should take (owner, 13 Dec 2026:
 * Approval workflows edits each flow's time limit).
 *
 * **A target, not a deadline.** Nothing happens when it passes: no request moves, no approver
 * changes and nothing is written. A step waiting longer than its flow's limit is shown as "past
 * time limit" in Approvals, worked out each time it is read, like Workflow's own service levels.
 * One limit per flow applies to each of its steps, counted from when the step started waiting.
 */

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

export interface StepTimeLimitView {
  readonly subjectKind: StepTimeLimitSubject;
  readonly subjectId: string;
  readonly hours: number;
}

export interface ListStepTimeLimits extends Query {
  readonly queryName: 'leave.step-time-limits';
}

/** Company configuration, no personal data: what Approvals reads to mark a step late. */
export const listStepTimeLimitsHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ListStepTimeLimits, { readonly items: readonly StepTimeLimitView[] }> => ({
  queryName: 'leave.step-time-limits',
  permission: LeavePermissions.read,

  handle: async () =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.stepTimeLimits.all(transaction);
      return success({
        items: found.map(({ subjectKind, subjectId, hours }) => ({
          subjectKind,
          subjectId,
          hours,
        })),
      });
    }),
});

export interface SetStepTimeLimit extends Command {
  readonly commandName: 'leave.set-step-time-limit';
  readonly subjectKind: StepTimeLimitSubject;
  readonly subjectId: string;
  /** Whole hours, 1 to a year; `null` removes the limit. */
  readonly hours: number | null;
}

const validLimit = (command: SetStepTimeLimit) => {
  const failures: { field: string; message: string }[] = [];
  if (!STEP_TIME_LIMIT_SUBJECTS.includes(command.subjectKind)) {
    failures.push({ field: 'subjectKind', message: 'must be leave_type or claim_type' });
  }
  if (
    command.hours !== null &&
    (!Number.isInteger(command.hours) ||
      command.hours < 1 ||
      command.hours > MAX_STEP_TIME_LIMIT_HOURS)
  ) {
    failures.push({ field: 'hours', message: 'must be whole hours, 1 to 8760' });
  }
  return failures;
};

/** The flow exists in this company: a leave type or a claim type it set up. */
const flowExists = async (
  dependencies: LeaveDependencies,
  transaction: Transaction,
  command: SetStepTimeLimit,
): Promise<boolean> =>
  command.subjectKind === 'leave_type'
    ? (await dependencies.stores.types.byId(transaction, command.subjectId)) !== undefined
    : (await dependencies.stores.claims.typeById(transaction, command.subjectId)) !== undefined;

/**
 * HR sets a flow's time limit, behind `leave.policy.manage`: the same people who set up leave and
 * claim types. It changes who is shown as late, never who decides.
 */
export const setStepTimeLimitHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<SetStepTimeLimit, StepTimeLimitView | { readonly cleared: true }> => ({
  commandName: 'leave.set-step-time-limit',
  permission: LeavePermissions.policyManage,

  validate: validLimit,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      if (!(await flowExists(dependencies, transaction, command))) {
        return notFound<StepTimeLimitView>(command.subjectKind.replace('_', ' '));
      }
      const store = dependencies.stores.stepTimeLimits;
      if (command.hours === null) {
        await store.clear(transaction, command.subjectKind, command.subjectId);
        return success({ cleared: true as const });
      }
      await store.put(transaction, {
        tenantId: currentTenant(),
        subjectKind: command.subjectKind,
        subjectId: command.subjectId,
        hours: command.hours,
      });
      return success({
        subjectKind: command.subjectKind,
        subjectId: command.subjectId,
        hours: command.hours,
      });
    }),
});
