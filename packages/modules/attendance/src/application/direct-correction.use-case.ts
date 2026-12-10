import { success, type Command, type CommandHandler, type Transaction } from '@work/kernel';

import { applyCorrection, directCorrection } from '../domain/correction.js';
import type { EventKind } from '../domain/attendance-vocabulary.js';

import { currentActor, currentTenant, notFound, refusedBy } from './attendance-context.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import { ownEmploymentForCheck } from './attendance-audience-port.js';
import {
  isDayLocked,
  lockedDay,
  ownDayUnknown,
  type CorrectionAffected,
} from './correction.use-case.js';
import {
  correctionTimeFits,
  markDayStale,
  timeOutsideDay,
  writeCorrectionEvent,
} from './correction-event.js';
import { recalculateOwnDay } from './own-day-now.js';

/**
 * HR corrects a punch directly (owner, 9 Dec 2026: "HR fixes it directly"; only HR, managers get no
 * correction power).
 *
 * An HR officer or HR administrator adds a missing punch, moves one, or takes one out, with a
 * reason. It applies at once: the new punch is written as a correction event that supersedes the
 * old one (never an edit), the correction row records who did it and why with
 * `applied_directly`, and the day is recalculated straight after. Nothing captured is deleted.
 *
 * **Never one's own day.** The person correcting is checked against their own employment, so an HR
 * officer cannot fix their own late arrival; that still goes through an ordinary request someone
 * else decides.
 */

export interface CorrectDirectlyCommand extends Command {
  readonly commandName: 'attendance.correct-directly';
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly kind: 'add_event' | 'amend_event' | 'remove_event';
  readonly targetEventId?: string;
  readonly proposedKind?: EventKind;
  readonly proposedOccurredAt?: Date;
  readonly reasonCode: string;
  readonly justification: string;
}

export const correctDirectlyHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<CorrectDirectlyCommand, CorrectionAffected> => ({
  commandName: 'attendance.correct-directly',
  permission: AttendancePermissions.correctionDirect,

  handle: async (command) => {
    const own = await ownEmploymentForCheck(dependencies.audience);

    if (own === null) return refusedBy<CorrectionAffected>(ownDayUnknown);
    if (own !== undefined && own === command.employmentId) {
      return refusedBy<CorrectionAffected>({
        reason: 'correction_own_day',
        messageKey: 'attendance.rejection.correction_own_day',
      });
    }

    const outcome = await dependencies.unitOfWork.execute(async (transaction) => {
      const employment = await dependencies.employment.find(
        command.employmentId,
        command.attendanceDate,
      );

      if (employment === undefined) return notFound<CorrectionAffected>('employment');
      if (await isDayLocked(transaction, dependencies, command)) {
        return refusedBy<CorrectionAffected>(lockedDay);
      }
      if (!(await targetBelongs(transaction, dependencies, command))) {
        return notFound<CorrectionAffected>('time event');
      }
      if (!(await correctionTimeFits(transaction, dependencies, command))) {
        return refusedBy<CorrectionAffected>(timeOutsideDay);
      }

      const now = dependencies.clock.now();
      const { commandName: _name, ...request } = command;
      const decided = directCorrection(
        { tenantId: currentTenant(), ...request, requestedBy: currentActor() },
        now,
      );

      if (!decided.ok) return refusedBy<CorrectionAffected>(decided.error);

      // The event first, then the row that points at it, so the row is written once, applied.
      const resultingEventId = await writeCorrectionEvent(
        transaction,
        dependencies,
        decided.value,
        now,
      );
      const applied = applyCorrection(decided.value, resultingEventId);

      if (!applied.ok) return refusedBy<CorrectionAffected>(applied.error);

      await dependencies.stores.corrections.insert(transaction, applied.value);
      await markDayStale(transaction, dependencies, applied.value, now);
      return success<CorrectionAffected>({
        correctionId: applied.value.id,
        state: applied.value.state,
        ...(resultingEventId === undefined ? {} : { resultingEventId }),
      });
    });

    // The day is worked out straight away, after the correction committed and never in its way.
    if (outcome.ok) {
      await recalculateOwnDay(dependencies, command.employmentId, command.attendanceDate);
    }
    return outcome;
  },
});

/** The punch being moved or taken out must be this person's, on this day. */
const targetBelongs = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  command: CorrectDirectlyCommand,
): Promise<boolean> => {
  if (command.targetEventId === undefined) return true;

  const target = await dependencies.stores.events.byId(transaction, command.targetEventId);

  return (
    target !== undefined &&
    target.employmentId === command.employmentId &&
    target.attendanceDate === command.attendanceDate
  );
};
