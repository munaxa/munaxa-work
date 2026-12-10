import {
  success,
  type Command,
  type CommandHandler,
  type Transaction,
  type ValidationFailure,
} from '@work/kernel';

import type { AttendanceRejection } from '../domain/attendance-rejection.js';

import { requestCorrection, withdrawCorrection } from '../domain/correction.js';
import { civilDateAt } from '../domain/zoned-time.js';

import {
  conflicted,
  currentActor,
  currentTenant,
  notFound,
  refusedBy,
} from './attendance-context.js';
import { noAttendanceAudience } from './attendance-audience-port.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import { AttendancePermissions } from './attendance-permissions.js';
import { correctionTimeFits, timeOutsideDay } from './correction-event.js';
import { isDayLocked, lockedDay, type CorrectionAffected } from './correction.use-case.js';
import { DEFAULT_ZONE, tenantZone, zoneFor } from './expectation-resolution.js';
import {
  OWN_REQUEST_DAYS,
  OWN_REQUEST_KINDS,
  OWN_REQUEST_REASON_CODE,
  OWN_REQUESTS_PER_MONTH,
  isOwnRequest,
  type OwnRequestKind,
} from './own-request-views.js';
import { shiftDate } from './self-service-views.js';

/**
 * An employee asks HR to fix a missed punch (owner, 10 Dec 2026, reversing "only HR corrects" of
 * 9 Dec for requests only: HR still decides every one).
 *
 * **Nothing changes until HR approves.** This writes a correction *request* and nothing else: no
 * event, no day marked stale. The ordinary decision (`attendance.decide-correction`) is what applies
 * it, under `attendance.correct.approve`, and the domain refuses a decision by the person who asked.
 * The decision also refuses the decider's own day, so an HR officer's own request goes to someone
 * else in HR.
 *
 * **Narrower than `attendance.request-correction` in every way:**
 *
 * - no employment in the command: whose day it is comes from the session (`ownEmployment`);
 * - only adding a missed clock-in or clock-out, never moving or taking out a punch;
 * - only today and the last {@link OWN_REQUEST_DAYS} days, never a locked (paid) day, never a time
 *   in the future, and the time must belong to that day;
 * - one open request per day and punch, and at most {@link OWN_REQUESTS_PER_MONTH} a month.
 */

export interface RequestOwnCorrection extends Command {
  readonly commandName: 'attendance.request-own-correction';
  readonly attendanceDate: string;
  readonly punchKind: OwnRequestKind;
  /** The real time of the missed punch, as the employee says it was. */
  readonly occurredAt: Date;
  /** What happened, in the employee's words. HR reads it before deciding. */
  readonly reason: string;
}

const REASON_LIMIT = 500;

export const validateOwnCorrection = (
  command: RequestOwnCorrection,
): readonly ValidationFailure[] => [
  ...((OWN_REQUEST_KINDS as readonly string[]).includes(command.punchKind)
    ? []
    : [{ field: 'punchKind', message: 'clock_in or clock_out' }]),
  ...(command.occurredAt instanceof Date && !Number.isNaN(command.occurredAt.getTime())
    ? []
    : [{ field: 'occurredAt', message: 'a date and time' }]),
  ...(typeof command.reason === 'string' &&
  command.reason.trim().length > 0 &&
  command.reason.length <= REASON_LIMIT
    ? []
    : [{ field: 'reason', message: `1 to ${String(REASON_LIMIT)} characters` }]),
];

const refusal = (reason: string): AttendanceRejection => ({
  reason,
  messageKey: `attendance.rejection.${reason}`,
});

/** Today's civil date and zone for the caller's own employment. */
const ownToday = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
  now: Date,
): Promise<{ readonly today: string; readonly zone: string }> => {
  const fallback = await tenantZone(dependencies, civilDateAt(now, DEFAULT_ZONE));
  const zone = await zoneFor(transaction, dependencies, {
    employmentId: own,
    onDate: civilDateAt(now, fallback),
    tenantZone: fallback,
  });
  return { today: civilDateAt(now, zone), zone };
};

/** What every check of one request reads. */
interface Asking {
  readonly transaction: Transaction;
  readonly dependencies: AttendanceDependencies;
  readonly own: string;
  readonly actor: string;
  readonly now: Date;
  readonly today: string;
  readonly zone: string;
}

/** Why this day and time cannot be asked about, or `undefined` when they can. */
const dayRefusal = async (
  { transaction, dependencies, own, now, today }: Asking,
  command: RequestOwnCorrection,
): Promise<AttendanceRejection | undefined> => {
  const date = command.attendanceDate;

  if (date > today || date < shiftDate(today, -OWN_REQUEST_DAYS)) {
    return refusal('own_request_too_old');
  }
  if (command.occurredAt.getTime() > now.getTime()) return refusal('own_request_in_future');
  if ((await dependencies.employment.find(own, date)) === undefined) {
    return refusal('employment_not_in_force');
  }
  if (await isDayLocked(transaction, dependencies, { employmentId: own, attendanceDate: date })) {
    return lockedDay;
  }
  const target = {
    employmentId: own,
    attendanceDate: date,
    proposedOccurredAt: command.occurredAt,
  };
  return (await correctionTimeFits(transaction, dependencies, target)) ? undefined : timeOutsideDay;
};

/** Why another request is not allowed now (one open per punch, a monthly cap), or `undefined`. */
const limitRefusal = async (
  { transaction, dependencies, own, actor, today, zone }: Asking,
  command: RequestOwnCorrection,
): Promise<AttendanceRejection | undefined> => {
  const mine = (
    await dependencies.stores.corrections.search(transaction, {
      employmentId: own,
      limit: 200,
      offset: 0,
    })
  ).items.filter((one) => one.employmentId === own && isOwnRequest(one, actor));
  const open = mine.some(
    (one) =>
      one.state === 'requested' &&
      one.attendanceDate === command.attendanceDate &&
      one.proposedKind === command.punchKind,
  );

  if (open) return refusal('own_request_already_open');
  const thisMonth = mine.filter(
    (one) => civilDateAt(one.requestedAt, zone).slice(0, 7) === today.slice(0, 7),
  );
  return thisMonth.length >= OWN_REQUESTS_PER_MONTH
    ? refusal('own_request_monthly_limit')
    : undefined;
};

export const requestOwnCorrectionHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<RequestOwnCorrection, CorrectionAffected> => ({
  commandName: 'attendance.request-own-correction',
  permission: AttendancePermissions.correctionRequestOwn,
  validate: validateOwnCorrection,

  handle: async (command) => {
    const own = await (dependencies.audience ?? noAttendanceAudience).ownEmployment();

    if (own === undefined) return conflicted<CorrectionAffected>('no_own_employment');

    return dependencies.unitOfWork.execute(async (transaction) => {
      const now = dependencies.clock.now();
      const actor = currentActor();
      const asking: Asking = {
        transaction,
        dependencies,
        own,
        actor,
        now,
        ...(await ownToday(transaction, dependencies, own, now)),
      };
      const refused = (await dayRefusal(asking, command)) ?? (await limitRefusal(asking, command));

      if (refused !== undefined) return refusedBy<CorrectionAffected>(refused);

      const requested = requestCorrection(
        {
          tenantId: currentTenant(),
          employmentId: own,
          attendanceDate: command.attendanceDate,
          kind: 'add_event',
          proposedKind: command.punchKind,
          proposedOccurredAt: command.occurredAt,
          reasonCode: OWN_REQUEST_REASON_CODE,
          justification: command.reason.trim(),
          requestedBy: actor,
          metadata: { askedBy: 'employee' },
        },
        now,
      );

      if (!requested.ok) return refusedBy<CorrectionAffected>(requested.error);

      await dependencies.stores.corrections.insert(transaction, requested.value);
      return success<CorrectionAffected>({
        correctionId: requested.value.id,
        state: requested.value.state,
      });
    });
  },
});

export interface WithdrawOwnCorrection extends Command {
  readonly commandName: 'attendance.withdraw-own-correction';
  readonly correctionId: string;
  readonly expectedVersion: number;
}

/**
 * The employee taking back their own request before HR decides it. The row stays, `withdrawn`, and
 * still counts toward the month, so asking and withdrawing cannot get round the limit. Somebody
 * else's request, or a fix HR made, reads as not found.
 */
export const withdrawOwnCorrectionHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<WithdrawOwnCorrection, CorrectionAffected> => ({
  commandName: 'attendance.withdraw-own-correction',
  permission: AttendancePermissions.correctionRequestOwn,

  handle: async (command) => {
    const own = await (dependencies.audience ?? noAttendanceAudience).ownEmployment();

    if (own === undefined) return conflicted<CorrectionAffected>('no_own_employment');

    return dependencies.unitOfWork.execute(async (transaction) => {
      const state = await dependencies.stores.corrections.byId(transaction, command.correctionId);
      const actor = currentActor();

      if (state === undefined || state.employmentId !== own || !isOwnRequest(state, actor)) {
        return notFound<CorrectionAffected>('correction');
      }

      const withdrawn = withdrawCorrection(state, actor);

      if (!withdrawn.ok) return refusedBy<CorrectionAffected>(withdrawn.error);

      await dependencies.stores.corrections.update(
        transaction,
        withdrawn.value,
        command.expectedVersion,
      );
      return success<CorrectionAffected>({
        correctionId: withdrawn.value.id,
        state: withdrawn.value.state,
      });
    });
  },
});
