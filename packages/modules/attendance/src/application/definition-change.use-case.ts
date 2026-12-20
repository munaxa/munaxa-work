import { success, type Command, type CommandHandler, type Transaction } from '@work/kernel';

import { addDays, type ShiftKind } from '../domain/attendance-vocabulary.js';
import { rosterEntry } from '../domain/roster-entry.js';
import {
  Schedule,
  scheduleAssignment,
  scheduleDay,
  type ScheduleState,
} from '../domain/schedule.js';
import { Shift, shiftSegment, type ShiftState } from '../domain/shift.js';
import { civilDateAt } from '../domain/zoned-time.js';

import {
  conflicted,
  currentActor,
  currentTenant,
  notFound,
  refusedBy,
} from './attendance-context.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import { DEFAULT_ZONE } from './expectation-resolution.js';

/**
 * Changing a shift or a rota from a date (owner test 20 Dec 2026: "add option to edit the shifts",
 * "also add option to edit rotas").
 *
 * **A published shift is never edited in place**, because attendance days were calculated from it
 * and somebody will dispute one. A change makes the *next version* — a new shift (or rota) with the
 * new times — and moves everything that used the old one over to it **from the chosen date**:
 *
 * - roster entries on or after the date now name the new shift (the old entries are soft-removed);
 * - every rota that runs the old shift gets its own next version, and the people on it move to the
 *   new version from the date: their assignment ends the day before, a new one starts on the date,
 *   and an assignment that had not started yet simply moves;
 * - the old version is marked superseded and stays readable, so days before the date keep exactly
 *   the times they were worked out with, and attendance and payroll history do not move;
 * - days from the date are marked for recalculation, in this same transaction.
 *
 * Under `attendance.schedule.publish`, because it publishes a new version in force.
 */

const FAR_FUTURE = '9999-12-31';
/** How far back a change may start: a shift set up wrong last month can be put right. */
const LOOK_BACK_DAYS = 31;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;

export interface DefinitionChanged {
  /** The new version's identifier. */
  readonly id: string;
  readonly replaces: string;
  readonly effectiveFrom: string;
  readonly rotasMoved: number;
  readonly peopleMoved: number;
}

export interface ChangeShiftCommand extends Command {
  readonly commandName: 'attendance.change-shift';
  readonly shiftId: string;
  readonly expectedVersion: number;
  readonly effectiveFrom: string;
  readonly name: Readonly<Record<string, string>>;
  readonly kind: ShiftKind;
  readonly startLocal: string;
  readonly endLocal: string;
  readonly graceInMinutes?: number;
  readonly graceOutMinutes?: number;
  readonly breakStartLocal?: string;
  readonly breakEndLocal?: string;
}

export interface ChangeScheduleCommand extends Command {
  readonly commandName: 'attendance.change-schedule';
  readonly scheduleId: string;
  readonly expectedVersion: number;
  readonly effectiveFrom: string;
  readonly name: Readonly<Record<string, string>>;
  /** The shift on each working position of the cycle; a position not listed is a rest day. */
  readonly placements: readonly { readonly cyclePosition: number; readonly shiftId: string }[];
}

const badDate = {
  reason: 'change_date_out_of_range',
  messageKey: 'attendance.rejection.change_date_out_of_range',
} as const;

/** The change date must be a date, and not further back than the look-back window. */
const dateAllowed = (dependencies: AttendanceDependencies, effectiveFrom: string): boolean => {
  if (!DATE.test(effectiveFrom)) return false;
  const today = civilDateAt(dependencies.clock.now(), DEFAULT_ZONE);
  return effectiveFrom >= addDays(today, -LOOK_BACK_DAYS);
};

/** `night-ac5cb0` becomes `night-ac5cb0-v2`; a clash gets a short suffix. Never shown to people. */
const nextCode = async (
  taken: (code: string) => Promise<boolean>,
  base: string,
  versionNumber: number,
): Promise<string> => {
  const stem = base.replace(/-v\d+$/u, '').slice(0, 50);
  const code = `${stem}-v${String(versionNumber)}`;
  return (await taken(code)) ? `${code}-${crypto.randomUUID().slice(0, 4)}` : code;
};

/** The work and break segments: one span, or work-break-work around an unpaid break. */
const segmentPlan = (
  command: ChangeShiftCommand,
): readonly { kind: 'work' | 'break'; startLocal: string; endLocal: string }[] =>
  command.breakStartLocal !== undefined && command.breakEndLocal !== undefined
    ? [
        { kind: 'work', startLocal: command.startLocal, endLocal: command.breakStartLocal },
        { kind: 'break', startLocal: command.breakStartLocal, endLocal: command.breakEndLocal },
        { kind: 'work', startLocal: command.breakEndLocal, endLocal: command.endLocal },
      ]
    : [{ kind: 'work', startLocal: command.startLocal, endLocal: command.endLocal }];

/** Days from the date onwards, for these people, are worked out again. */
const markFrom = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  people: ReadonlySet<string>,
  from: string,
): Promise<void> => {
  for (const employmentId of people) {
    await dependencies.stores.days.markStale(
      transaction,
      { employmentId, from, to: FAR_FUTURE },
      dependencies.clock.now(),
    );
  }
};

/** People on a rota move to its next version from the date. Returns who moved. */
const moveAssignments = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  change: { readonly from: string; readonly oldId: string; readonly newId: string },
): Promise<Set<string>> => {
  const moved = new Set<string>();
  const now = dependencies.clock.now();
  for (const old of await dependencies.stores.assignments.forSchedule(transaction, change.oldId)) {
    if (old.effectiveTo !== undefined && old.effectiveTo < change.from) continue;
    const starts = old.effectiveFrom >= change.from ? old.effectiveFrom : change.from;
    if (old.effectiveFrom >= change.from) {
      await dependencies.stores.assignments.remove(transaction, old.id, old.version);
    } else {
      await dependencies.stores.assignments.update(
        transaction,
        { ...old, effectiveTo: addDays(change.from, -1) },
        old.version,
      );
    }
    const next = scheduleAssignment(
      {
        tenantId: currentTenant(),
        employmentId: old.employmentId,
        scheduleId: change.newId,
        effectiveFrom: starts,
        ...(old.effectiveTo === undefined ? {} : { effectiveTo: old.effectiveTo }),
        reasonCode: 'definition-changed',
      },
      now,
    );
    if (!next.ok) continue;
    await dependencies.stores.assignments.insert(transaction, next.value);
    moved.add(old.employmentId);
  }
  return moved;
};

/**
 * A rota's next version, with the shifts mapped, published, and its people moved over from the
 * date. The old version is marked superseded.
 */
const nextSchedule = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  old: ScheduleState,
  change: {
    readonly from: string;
    readonly name: Readonly<Record<string, string>>;
    readonly placements: readonly { readonly cyclePosition: number; readonly shiftId: string }[];
    readonly expectedVersion: number;
  },
): Promise<{ readonly id: string; readonly people: Set<string> } | undefined> => {
  const now = dependencies.clock.now();
  const versionNumber = old.versionNumber + 1;
  const defined = Schedule.define(
    {
      tenantId: currentTenant(),
      code: await nextCode(
        async (code) =>
          (await dependencies.stores.schedules.byCode(transaction, code)) !== undefined,
        old.code,
        versionNumber,
      ),
      name: change.name,
      zone: old.zone,
      cycleLengthDays: old.cycleLengthDays,
      cycleAnchorDate: old.cycleAnchorDate,
      versionNumber,
      metadata: { ...old.metadata, replaces: old.id, effectiveFrom: change.from },
    },
    now,
  );
  if (!defined.ok) return undefined;
  const schedule = defined.value;
  if (!schedule.publish(change.placements.length, currentActor(), now).ok) return undefined;
  await dependencies.stores.schedules.insert(transaction, schedule.snapshot());
  for (const placement of change.placements) {
    const day = scheduleDay(
      {
        tenantId: currentTenant(),
        scheduleId: schedule.id,
        cyclePosition: placement.cyclePosition,
        shiftId: placement.shiftId,
        cycleLengthDays: old.cycleLengthDays,
      },
      now,
    );
    if (!day.ok) return undefined;
    await dependencies.stores.scheduleDays.insert(transaction, day.value);
  }
  const retired = Schedule.rehydrate(old);
  retired.supersede();
  await dependencies.stores.schedules.update(
    transaction,
    retired.snapshot(),
    change.expectedVersion,
  );
  const people = await moveAssignments(transaction, dependencies, {
    from: change.from,
    oldId: old.id,
    newId: schedule.id,
  });
  return { id: schedule.id, people };
};

/** The new shift, with its segments, published. */
const nextShift = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  old: ShiftState,
  command: ChangeShiftCommand,
): Promise<Shift | undefined> => {
  const now = dependencies.clock.now();
  const versionNumber = old.versionNumber + 1;
  const defined = Shift.define(
    {
      tenantId: currentTenant(),
      code: await nextCode(
        async (code) => (await dependencies.stores.shifts.byCode(transaction, code)) !== undefined,
        old.code,
        versionNumber,
      ),
      name: command.name,
      kind: command.kind,
      startLocal: command.startLocal,
      endLocal: command.endLocal,
      graceInMinutes: command.graceInMinutes ?? old.graceInMinutes,
      graceOutMinutes: command.graceOutMinutes ?? old.graceOutMinutes,
      versionNumber,
      metadata: { ...old.metadata, replaces: old.id, effectiveFrom: command.effectiveFrom },
    },
    now,
  );
  if (!defined.ok) return undefined;
  const shift = defined.value;
  const segments = [];
  for (const [index, piece] of segmentPlan(command).entries()) {
    const segment = shiftSegment(
      { tenantId: currentTenant(), shiftId: shift.id, sequence: index + 1, ...piece },
      now,
    );
    if (!segment.ok) return undefined;
    segments.push(segment.value);
  }
  const workCount = segments.filter((segment) => segment.kind === 'work').length;
  if (!shift.publish(workCount, currentActor(), now).ok) return undefined;
  await dependencies.stores.shifts.insert(transaction, shift.snapshot());
  for (const segment of segments) await dependencies.stores.segments.insert(transaction, segment);
  return shift;
};

/** Roster entries on or after the date that named the old shift now name the new one. */
const moveRoster = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  change: { readonly from: string; readonly oldId: string; readonly newId: string },
): Promise<Set<string>> => {
  const people = new Set<string>();
  const now = dependencies.clock.now();
  const entries = await dependencies.stores.rosters.between(transaction, change.from, FAR_FUTURE);
  for (const entry of entries.filter((one) => one.shiftId === change.oldId)) {
    const next = rosterEntry(
      {
        tenantId: currentTenant(),
        employmentId: entry.employmentId,
        onDate: entry.onDate,
        kind: entry.kind,
        shiftId: change.newId,
        ...(entry.reasonCode === undefined ? {} : { reasonCode: entry.reasonCode }),
        ...(entry.note === undefined ? {} : { note: entry.note }),
      },
      now,
    );
    if (!next.ok) continue;
    await dependencies.stores.rosters.remove(transaction, entry.id, entry.version);
    await dependencies.stores.rosters.insert(transaction, next.value);
    people.add(entry.employmentId);
  }
  return people;
};

export const changeShiftHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<ChangeShiftCommand, DefinitionChanged> => ({
  commandName: 'attendance.change-shift',
  permission: AttendancePermissions.schedulePublish,

  handle: async (command) => {
    if (!dateAllowed(dependencies, command.effectiveFrom)) {
      return refusedBy<DefinitionChanged>(badDate);
    }
    return dependencies.unitOfWork.execute(async (transaction) => {
      const old = await dependencies.stores.shifts.byId(transaction, command.shiftId);

      if (old === undefined) return notFound<DefinitionChanged>('shift');
      if (old.status !== 'published') return conflicted<DefinitionChanged>('shift_not_published');

      const shift = await nextShift(transaction, dependencies, old, command);

      if (shift === undefined) return conflicted<DefinitionChanged>('shift_change_invalid');

      const retired = Shift.rehydrate(old);
      retired.supersede();
      await dependencies.stores.shifts.update(
        transaction,
        retired.snapshot(),
        command.expectedVersion,
      );

      const change = { from: command.effectiveFrom, oldId: old.id, newId: shift.id };
      const people = await moveRoster(transaction, dependencies, change);
      let rotasMoved = 0;
      for (const schedule of await dependencies.stores.schedules.all(transaction)) {
        if (schedule.status !== 'published') continue;
        const days = await dependencies.stores.scheduleDays.forSchedule(transaction, schedule.id);
        if (!days.some((day) => day.shiftId === old.id)) continue;
        const moved = await nextSchedule(transaction, dependencies, schedule, {
          from: command.effectiveFrom,
          name: { en: schedule.name.en, ar: schedule.name.ar },
          placements: days.map((day) => ({
            cyclePosition: day.cyclePosition,
            shiftId: day.shiftId === old.id ? shift.id : day.shiftId,
          })),
          expectedVersion: schedule.version,
        });
        if (moved === undefined) return conflicted<DefinitionChanged>('schedule_change_invalid');
        rotasMoved += 1;
        for (const person of moved.people) people.add(person);
      }
      await markFrom(transaction, dependencies, people, command.effectiveFrom);
      return success<DefinitionChanged>({
        id: shift.id,
        replaces: old.id,
        effectiveFrom: command.effectiveFrom,
        rotasMoved,
        peopleMoved: people.size,
      });
    });
  },
});

export const changeScheduleHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<ChangeScheduleCommand, DefinitionChanged> => ({
  commandName: 'attendance.change-schedule',
  permission: AttendancePermissions.schedulePublish,

  handle: async (command) => {
    if (!dateAllowed(dependencies, command.effectiveFrom)) {
      return refusedBy<DefinitionChanged>(badDate);
    }
    return dependencies.unitOfWork.execute(async (transaction) => {
      const old = await dependencies.stores.schedules.byId(transaction, command.scheduleId);

      if (old === undefined) return notFound<DefinitionChanged>('schedule');
      if (old.status !== 'published') {
        return conflicted<DefinitionChanged>('schedule_not_published');
      }
      const shifts = await dependencies.stores.shifts.byIds(
        transaction,
        command.placements.map((placement) => placement.shiftId),
      );
      const published = new Set(
        shifts.filter((shift) => shift.status === 'published').map((shift) => shift.id),
      );
      if (command.placements.some((placement) => !published.has(placement.shiftId))) {
        return conflicted<DefinitionChanged>('shift_not_published');
      }

      const moved = await nextSchedule(transaction, dependencies, old, {
        from: command.effectiveFrom,
        name: command.name,
        placements: command.placements,
        expectedVersion: command.expectedVersion,
      });

      if (moved === undefined) return conflicted<DefinitionChanged>('schedule_change_invalid');
      await markFrom(transaction, dependencies, moved.people, command.effectiveFrom);
      return success<DefinitionChanged>({
        id: moved.id,
        replaces: old.id,
        effectiveFrom: command.effectiveFrom,
        rotasMoved: 1,
        peopleMoved: moved.people.size,
      });
    });
  },
});
