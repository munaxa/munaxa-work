import {
  success,
  type Command,
  type CommandHandler,
  type HandlerFailure,
  type Result,
  type Transaction,
} from '@work/kernel';

import {
  applyCorrection,
  decideCorrection,
  requestCorrection,
  withdrawCorrection,
  type CorrectionRequestState,
} from '../domain/correction.js';
import type { CorrectionKind, EventKind } from '../domain/attendance-vocabulary.js';

import { currentActor, currentTenant, notFound, refusedBy } from './attendance-context.js';
import {
  correctionTimeFits,
  markDayStale,
  timeOutsideDay,
  writeCorrectionEvent,
} from './correction-event.js';
import { AttendancePermissions } from './attendance-permissions.js';
import { ownEmploymentForCheck } from './attendance-audience-port.js';
import { recalculateOwnDay } from './own-day-now.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';

/**
 * Correcting attendance without ever rewriting what was captured.
 *
 * The chain, and every link survives:
 *
 * ```
 * original event  ──►  request  ──►  decision by a named human  ──►
 * new event (supersedes the original)  ──►  the day is marked stale  ──►  recalculation
 * ```
 *
 * **Applying a correction inserts an event; it never updates one.** The superseded event stays in
 * the table, stays readable, and simply leaves the day's arithmetic (ADR-0052). That is the
 * difference between a corrected record and a rewritten one, and it is what somebody disputing a
 * month's pay depends on.
 *
 * **Recalculation is not triggered by an event.** The day is marked in this transaction and the
 * reconciliation query finds it, because event delivery here is at-most-once (ADR-0053).
 */

export interface CorrectionAffected {
  readonly correctionId: string;
  readonly state: string;
  readonly resultingEventId?: string;
}

export interface RequestCorrectionCommand extends Command {
  readonly commandName: 'attendance.request-correction';
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly kind: CorrectionKind;
  readonly targetEventId?: string;
  readonly proposedKind?: EventKind;
  readonly proposedOccurredAt?: Date;
  readonly proposedMinutes?: number;
  readonly reasonCode: string;
  readonly justification: string;
}

export const requestCorrectionHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<RequestCorrectionCommand, CorrectionAffected> => ({
  commandName: 'attendance.request-correction',
  permission: AttendancePermissions.correctionRequest,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const employment = await dependencies.employment.find(
        command.employmentId,
        command.attendanceDate,
      );

      if (employment === undefined) return notFound<CorrectionAffected>('employment');
      if (!(await correctionTimeFits(transaction, dependencies, command))) {
        return refusedBy<CorrectionAffected>(timeOutsideDay);
      }

      const requested = requestCorrection(
        {
          tenantId: currentTenant(),
          ...command,
          // From the authenticated context, never from the body. A requester a caller could name is
          // a requester a caller could impersonate.
          requestedBy: currentActor(),
        },
        dependencies.clock.now(),
      );

      if (!requested.ok) return refusedBy(requested.error);

      await dependencies.stores.corrections.insert(transaction, requested.value);
      return success({ correctionId: requested.value.id, state: requested.value.state });
    }),
});

export interface DecideCorrectionCommand extends Command {
  readonly commandName: 'attendance.decide-correction';
  readonly correctionId: string;
  readonly approve: boolean;
  readonly note?: string;
  readonly expectedVersion: number;
}

/**
 * Approving or rejecting, and applying what was approved in the same transaction.
 *
 * **Self-approval is refused** even when the caller holds both permissions, because a control that
 * depends on nobody being granted two roles is a control that fails the first time somebody is —
 * and on a small team somebody always is. The database says the same thing with a check constraint.
 */
export const decideCorrectionHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<DecideCorrectionCommand, CorrectionAffected> => ({
  commandName: 'attendance.decide-correction',
  permission: AttendancePermissions.correctionApprove,

  handle: async (command) => {
    // The decider's own employment, read before the transaction like the direct fix does: an HR
    // officer never decides a correction to their own day, whoever asked for it (owner, 10 Dec).
    const decidersOwn = await ownEmploymentForCheck(dependencies.audience);

    if (decidersOwn === null) return refusedBy<CorrectionAffected>(ownDayUnknown);

    let decidedDay: { employmentId: string; attendanceDate: string } | undefined;
    const outcome = await dependencies.unitOfWork.execute(
      async (transaction): Promise<Result<CorrectionAffected, HandlerFailure>> => {
        const state = await dependencies.stores.corrections.byId(transaction, command.correctionId);

        if (state === undefined) return notFound<CorrectionAffected>('correction');
        decidedDay = { employmentId: state.employmentId, attendanceDate: state.attendanceDate };
        if (decidersOwn !== undefined && decidersOwn === state.employmentId) {
          return refusedBy<CorrectionAffected>(ownDay);
        }

        const now = dependencies.clock.now();
        const decided = decideCorrection(
          state,
          {
            approve: command.approve,
            decidedBy: currentActor(),
            ...(command.note === undefined ? {} : { note: command.note }),
          },
          now,
        );

        if (!decided.ok) return refusedBy(decided.error);
        if (command.approve && (await isDayLocked(transaction, dependencies, state))) {
          return refusedBy<CorrectionAffected>(lockedDay);
        }
        if (!command.approve) {
          await dependencies.stores.corrections.update(
            transaction,
            decided.value,
            command.expectedVersion,
          );
          return success({ correctionId: decided.value.id, state: decided.value.state });
        }
        return applyApproved(
          transaction,
          dependencies,
          decided.value,
          command.expectedVersion,
          now,
        );
      },
    );

    // An approved punch shows in the day straight away, after the decision committed.
    if (outcome.ok && command.approve && decidedDay !== undefined) {
      await recalculateOwnDay(dependencies, decidedDay.employmentId, decidedDay.attendanceDate);
    }
    return outcome;
  },
});

/** Who the decider is could not be read, so their own day cannot be ruled out (review L-2). */
export const ownDayUnknown = {
  reason: 'own_employment_unknown',
  messageKey: 'attendance.rejection.own_employment_unknown',
} as const;

/** Deciding a correction to one's own day, whoever asked for it. */
export const ownDay = {
  reason: 'correction_own_day',
  messageKey: 'attendance.rejection.correction_own_day',
} as const;

/**
 * A frozen day is not corrected (audit H-2): its figures are in a payable snapshot. The correction
 * belongs to the next period's adjustment, and saying so beats a change payroll never sees.
 */
export const lockedDay = {
  reason: 'day_locked',
  messageKey: 'attendance.rejection.day_locked',
} as const;

export const isDayLocked = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  target: { readonly employmentId: string; readonly attendanceDate: string },
): Promise<boolean> => {
  const day = await dependencies.stores.days.byDate(
    transaction,
    target.employmentId,
    target.attendanceDate,
  );

  return day?.state === 'locked';
};

/**
 * Carries out an approved correction.
 *
 * A `remove_event` produces a superseding event of the *opposite* nature — it is recorded as a
 * correction whose only job is to take the original out of the arithmetic — rather than deleting
 * anything. A `manual_day` and an `overtime` request record the decision and mark the day; they
 * write no punch, because inventing one would put a time nobody stood at a door into the record.
 */
const applyApproved = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  correction: CorrectionRequestState,
  expectedVersion: number,
  now: Date,
): Promise<ReturnType<typeof success<CorrectionAffected>>> => {
  const resultingEventId = await writeCorrectionEvent(transaction, dependencies, correction, now);
  const applied = applyCorrection(correction, resultingEventId);
  const final = applied.ok ? applied.value : correction;

  await dependencies.stores.corrections.update(transaction, final, expectedVersion);
  await markDayStale(transaction, dependencies, correction, now);
  return success({
    correctionId: final.id,
    state: final.state,
    ...(resultingEventId === undefined ? {} : { resultingEventId }),
  });
};

export interface WithdrawCorrectionCommand extends Command {
  readonly commandName: 'attendance.withdraw-correction';
  readonly correctionId: string;
  readonly expectedVersion: number;
}

/** Withdrawing your own undecided request. The row stays; nothing is deleted. */
export const withdrawCorrectionHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<WithdrawCorrectionCommand, CorrectionAffected> => ({
  commandName: 'attendance.withdraw-correction',
  permission: AttendancePermissions.correctionRequest,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const state = await dependencies.stores.corrections.byId(transaction, command.correctionId);

      if (state === undefined) return notFound<CorrectionAffected>('correction');

      const withdrawn = withdrawCorrection(state, currentActor());

      if (!withdrawn.ok) return refusedBy(withdrawn.error);

      await dependencies.stores.corrections.update(
        transaction,
        withdrawn.value,
        command.expectedVersion,
      );
      return success({ correctionId: withdrawn.value.id, state: withdrawn.value.state });
    }),
});
