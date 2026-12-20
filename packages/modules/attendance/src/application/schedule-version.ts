import type { Transaction } from '@work/kernel';

import { addDays } from '../domain/attendance-vocabulary.js';
import {
  Schedule,
  scheduleAssignment,
  scheduleDay,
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

/** The new version's days, one per placement. False when one is refused. */
const placeDays = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  scheduleId: string,
  cycleLengthDays: number,
  placements: readonly { readonly cyclePosition: number; readonly shiftId: string }[],
): Promise<boolean> => {
  const now = dependencies.clock.now();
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
    if (!day.ok) return false;
    await dependencies.stores.scheduleDays.insert(transaction, day.value);
  }
  return true;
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
  if (!defined.ok) return undefined;
  const schedule = defined.value;
  if (!schedule.publish(change.placements.length, currentActor(), now).ok) return undefined;
  await dependencies.stores.schedules.insert(transaction, schedule.snapshot());
  if (
    !(await placeDays(
      transaction,
      dependencies,
      schedule.id,
      old.cycleLengthDays,
      change.placements,
    ))
  ) {
    return undefined;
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
