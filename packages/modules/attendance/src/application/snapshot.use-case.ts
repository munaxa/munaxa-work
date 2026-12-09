import { createHash } from 'node:crypto';

import { success, uuidV7, type Command, type CommandHandler, type Transaction } from '@work/kernel';

import { AttendanceDay } from '../domain/attendance-day.js';
import type { AttendanceDayState } from '../domain/attendance-day-state.js';
import { isCivilDate } from '../domain/attendance-vocabulary.js';

import { conflicted, currentActor, currentTenant } from './attendance-context.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import type { SnapshotDayLine, SnapshotState } from './attendance-ports.js';
import { openExpectedDays } from './expected-days.js';
import { recalculateOne } from './recalculate.use-case.js';

/**
 * Freezing a period into the shape Payroll reads.
 *
 * **Frozen means frozen.** A later correction never alters a snapshot; it produces sequence *n+1*.
 * Payroll records which sequence it paid, and a dispute six months later can compare the two. That
 * is ADR-0048's immutability argument applied to a number rather than to a checklist — and it is
 * impossible to retrofit once a customer has run a payroll (ADR-0054).
 *
 * **Attendance does not own the payroll period.** The range comes from the caller, because a payroll
 * calendar is Payroll's and inventing one here would give the product two owners of "when does the
 * month end".
 *
 * **Nothing is filtered out to make the number look better.** `daysUnapproved` and
 * `blockingExceptions` are on the contract, so Payroll decides visibly rather than being handed a
 * silently incomplete month.
 */

export interface FreezePeriodCommand extends Command {
  readonly commandName: 'attendance.freeze-period';
  readonly employmentId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
}

export interface PeriodFrozen {
  readonly snapshotId: string;
  readonly employmentId: string;
  readonly sequence: number;
  readonly workedMinutes: number;
  readonly overtimeCandidateMinutes: number;
  readonly daysUnapproved: number;
  readonly blockingExceptions: number;
}

export const freezePeriodHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<FreezePeriodCommand, PeriodFrozen> => ({
  commandName: 'attendance.freeze-period',
  permission: AttendancePermissions.periodFreeze,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      if (!isCivilDate(command.periodStart) || !isCivilDate(command.periodEnd)) {
        return conflicted('period_malformed');
      }
      if (command.periodEnd < command.periodStart)
        return conflicted('period_ends_before_it_begins');

      const prepared = await payableDays(transaction, dependencies, command);

      if (typeof prepared === 'string') return conflicted<PeriodFrozen>(prepared);

      const days = prepared;
      const now = dependencies.clock.now();
      const previous = await dependencies.stores.snapshots.latest(
        transaction,
        command.employmentId,
        command.periodStart,
        command.periodEnd,
      );
      const blocking = await dependencies.stores.exceptions.countBlocking(
        transaction,
        command.employmentId,
        command.periodStart,
        command.periodEnd,
      );
      const snapshot = snapshotOf(command, days, {
        sequence: (previous?.sequence ?? 0) + 1,
        blocking,
        frozenAt: now,
        frozenBy: currentActor(),
      });

      await dependencies.stores.snapshots.insert(transaction, snapshot);
      await lockApproved(transaction, dependencies, days, now);
      return success({
        snapshotId: snapshot.id,
        employmentId: snapshot.employmentId,
        sequence: snapshot.sequence,
        workedMinutes: snapshot.workedMinutes,
        overtimeCandidateMinutes: snapshot.overtimeCandidateMinutes,
        daysUnapproved: snapshot.daysUnapproved,
        blockingExceptions: snapshot.blockingExceptions,
      });
    }),
});

/**
 * The period's days, made ready to freeze, or why they cannot be.
 *
 * Days nobody punched on are opened first (audit C-3): a period whose absences have no day freezes
 * a month that looks attended. Every day still out of date is then worked out here, in the same
 * transaction, so what is frozen is what the rules say today. Only signed-off days are payable
 * (audit H): before the audit a period froze with any number of unapproved days, and the count
 * travelled to Payroll, which nothing read.
 */
const payableDays = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  command: FreezePeriodCommand,
): Promise<readonly AttendanceDayState[] | 'days_awaiting_recalculation' | 'days_not_approved'> => {
  const period = {
    employmentId: command.employmentId,
    from: command.periodStart,
    to: command.periodEnd,
  };

  await openExpectedDays(transaction, dependencies, period);
  for (const day of await dependencies.stores.days.forPeriod(
    transaction,
    period.employmentId,
    period.from,
    period.to,
  )) {
    if (!AttendanceDay.rehydrate(day).isStale && day.calculatedAt !== undefined) continue;
    if (!(await recalculateOne(transaction, dependencies, day)).ok) {
      return 'days_awaiting_recalculation';
    }
  }

  const days = await dependencies.stores.days.forPeriod(
    transaction,
    period.employmentId,
    period.from,
    period.to,
  );

  return days.every((day) => day.state === 'approved' || day.state === 'locked')
    ? days
    : 'days_not_approved';
};

const snapshotOf = (
  command: FreezePeriodCommand,
  days: readonly AttendanceDayState[],
  meta: {
    readonly sequence: number;
    readonly blocking: number;
    readonly frozenAt: Date;
    readonly frozenBy: string;
  },
): SnapshotState => {
  const total = (pick: (day: AttendanceDayState) => number): number =>
    days.reduce((sum, day) => sum + pick(day), 0);
  const approved = days.filter((day) => day.state === 'approved' || day.state === 'locked').length;
  const lines = linesOf(days);

  return {
    id: uuidV7(meta.frozenAt.getTime()),
    tenantId: currentTenant(),
    employmentId: command.employmentId,
    periodStart: command.periodStart,
    periodEnd: command.periodEnd,
    sequence: meta.sequence,
    frozenAt: meta.frozenAt,
    frozenBy: meta.frozenBy,
    workedMinutes: total((day) => day.workedMinutes),
    rawWorkedMinutes: total((day) => day.rawWorkedMinutes),
    nightMinutes: total((day) => day.nightMinutes),
    // Worked on a rest day or a holiday, apart: Payroll prices it differently (Jordan Labour Law
    // Art. 59, at least 150%), and a single total could not tell it from an ordinary day.
    restDayWorkedMinutes: total((day) => (day.dayKind === 'rest' ? day.workedMinutes : 0)),
    holidayWorkedMinutes: total((day) => (day.dayKind === 'holiday' ? day.workedMinutes : 0)),
    regularCandidateMinutes: total((day) => day.regularCandidateMinutes),
    overtimeCandidateMinutes: total((day) => day.overtimeCandidateMinutes),
    unpaidMinutes: total((day) => day.unpaidMinutes),
    absenceMinutes: total((day) => day.absenceMinutes),
    leaveMinutes: total((day) => day.leaveMinutes),
    // The weakest answer any day gave. A month containing one day Leave could not be asked about is
    // a month whose absence figure is not yet settled, and saying `none` would hide that.
    leaveState: weakestLeaveState(days),
    daysTotal: days.length,
    daysApproved: approved,
    daysUnapproved: days.length - approved,
    blockingExceptions: meta.blocking,
    calculationVersion: Math.max(0, ...days.map((day) => day.calculationVersion)),
    inputsDigest: digestOf(lines),
    days: lines,
    version: 0,
  };
};

const weakestLeaveState = (days: readonly AttendanceDayState[]): string => {
  if (days.some((day) => day.leaveState === 'unknown')) return 'unknown';
  if (days.some((day) => day.leaveState === 'applied')) return 'applied';
  return 'none';
};

/** One line per day, in date order: what each day contributed, kept beside the totals (audit H). */
const linesOf = (days: readonly AttendanceDayState[]): readonly SnapshotDayLine[] =>
  [...days]
    .sort((left, right) => left.attendanceDate.localeCompare(right.attendanceDate))
    .map((day) => ({
      attendanceDate: day.attendanceDate,
      dayKind: day.dayKind,
      state: day.state,
      expectedMinutes: day.expectedMinutes,
      workedMinutes: day.workedMinutes,
      rawWorkedMinutes: day.rawWorkedMinutes,
      nightMinutes: day.nightMinutes,
      regularCandidateMinutes: day.regularCandidateMinutes,
      overtimeCandidateMinutes: day.overtimeCandidateMinutes,
      unpaidBreakMinutes: day.unpaidMinutes,
      absenceMinutes: day.absenceMinutes,
      leaveMinutes: day.leaveMinutes,
      leaveState: day.leaveState,
      calculationVersion: day.calculationVersion,
      inputsDigest: day.inputsDigest,
    }));

/**
 * A fingerprint of the days this snapshot was built from.
 *
 * Payroll can prove which attendance it paid, and a re-freeze after a correction produces a
 * different digest — which is exactly how a dispute is settled rather than argued. A full SHA-256
 * over every line: before the audit it was the first eight characters of each day's digest, cut at
 * 64 characters, so it covered the first eight days of a month and nothing after them.
 */
const digestOf = (lines: readonly SnapshotDayLine[]): string =>
  createHash('sha256').update(JSON.stringify(lines)).digest('hex');

/** Approved days become locked, so a later correction is visibly a change to a frozen period. */
const lockApproved = async (
  transaction: Parameters<AttendanceDependencies['stores']['days']['update']>[0],
  dependencies: AttendanceDependencies,
  days: readonly AttendanceDayState[],
  now: Date,
): Promise<void> => {
  for (const state of days) {
    if (state.state !== 'approved') continue;

    const day = AttendanceDay.rehydrate(state);

    if (!day.lock(now).ok) continue;
    await dependencies.stores.days.update(transaction, day.snapshot(), state.version);
  }
};
