import type { Transaction } from '@work/kernel';

import { addDays } from '../domain/attendance-vocabulary.js';
import {
  Schedule,
  scheduleAssignment,
  scheduleDay,
  type ScheduleDayState,
  type ScheduleState,
} from '../domain/schedule.js';

import { currentActor, currentTenant } from './attendance-context.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';

/**
 * A rota's next version for a shift or rota change from a date (see definition-change.use-case):
 * the new version is published with its days, the old one superseded, and its people moved over.
 */
/** `night-ac5cb0` becomes `night-ac5cb0-v2`; a clash gets a short suffix. Never shown to people. */
export const nextCode = async (
  taken: (code: string) => Promise<boolean>,
  base: string,
  versionNumber: number,
): Promise<string> => {
  const stem = base.replace(/-v\d+$/u, '').slice(0, 50);
  const code = `${stem}-v${String(versionNumber)}`;
  return (await taken(code)) ? `${code}-${crypto.randomUUID().slice(0, 4)}` : code;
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

type Placement = { readonly cyclePosition: number; readonly shiftId: string };

/**
 * The placements fit the rota: at least one, each day of the cycle at most once, and every
 * position inside the cycle. Checked before anything is written (security review 20 Dec, M-1).
 */
export const placementsFit = (placements: readonly Placement[], cycleLengthDays: number): boolean =>
  placements.length > 0 &&
  new Set(placements.map((placement) => placement.cyclePosition)).size === placements.length &&
  placements.every(
    (placement) =>
      Number.isInteger(placement.cyclePosition) &&
      placement.cyclePosition >= 0 &&
      placement.cyclePosition < cycleLengthDays,
  );

/** The new version's days, one per placement, built before any write. Undefined when refused. */
const daysOf = (
  scheduleId: string,
  cycleLengthDays: number,
  placements: readonly Placement[],
  now: Date,
): ScheduleDayState[] | undefined => {
  const days = [];
  for (const placement of placements) {
    const day = scheduleDay(
      {
        tenantId: currentTenant(),
        scheduleId,
        cyclePosition: placement.cyclePosition,
        shiftId: placement.shiftId,
        cycleLengthDays,
      },
      now,
    );
    if (!day.ok) return undefined;
    days.push(day.value);
  }
  return days;
};

/**
 * A rota's next version, with the shifts mapped, published, and its people moved over from the
 * date. The old version is marked superseded.
 */
export const nextSchedule = async (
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
  if (!defined.ok || !placementsFit(change.placements, old.cycleLengthDays)) return undefined;
  const schedule = defined.value;
  if (!schedule.publish(change.placements.length, currentActor(), now).ok) return undefined;
  const days = daysOf(schedule.id, old.cycleLengthDays, change.placements, now);
  if (days === undefined) return undefined;
  // Every check is above this line: from here on, the writes go in together or not at all.
  await dependencies.stores.schedules.insert(transaction, schedule.snapshot());
  for (const day of days) await dependencies.stores.scheduleDays.insert(transaction, day);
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

const FAR_FUTURE = '9999-12-31';

/** Days from the date onwards, for these people, are worked out again. */
export const markFrom = async (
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
