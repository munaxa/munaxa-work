import type { Transaction } from '@work/kernel';

import { AttendanceDay } from '../domain/attendance-day.js';
import type { AttendanceRejection } from '../domain/attendance-rejection.js';
import type { CorrectionRequestState } from '../domain/correction.js';
import { recordTimeEvent } from '../domain/time-event.js';
import { addDays } from '../domain/attendance-vocabulary.js';
import { instantAt } from '../domain/zoned-time.js';

import { currentTenant } from './attendance-context.js';
import { tenantZone, zoneFor } from './expectation-resolution.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';

/** Writing what a correction calls for, and the day it touches. Split from the use case for size. */

const HALF_DAY_MS = 12 * 60 * 60 * 1000;

export const timeOutsideDay: AttendanceRejection = {
  reason: 'correction_time_outside_day',
  messageKey: 'attendance.rejection.correction_time_outside_day',
};

/**
 * A corrected time must belong to the day it is filed under (security review L-2): from twelve hours
 * before the day starts to twelve hours after it ends, in the day's zone, which covers a night
 * shift's morning and nothing further. Without it a correction "for Monday" could carry any instant.
 */
export const correctionTimeFits = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  request: {
    readonly employmentId: string;
    readonly attendanceDate: string;
    readonly proposedOccurredAt?: Date | undefined;
  },
): Promise<boolean> => {
  if (request.proposedOccurredAt === undefined) return true;

  const zone = await zoneFor(transaction, dependencies, {
    employmentId: request.employmentId,
    onDate: request.attendanceDate,
    tenantZone: await tenantZone(dependencies, request.attendanceDate),
  });
  const from = instantAt(request.attendanceDate, '00:00', zone).getTime() - HALF_DAY_MS;
  const to = instantAt(addDays(request.attendanceDate, 1), '00:00', zone).getTime() + HALF_DAY_MS;
  const at = request.proposedOccurredAt.getTime();

  return at >= from && at <= to;
};

/**
 * Writes the event an approved correction calls for — or none, when the correction is a removal.
 *
 * **A removal writes nothing.** The original event is not deleted, not edited, and not shadowed by
 * a tombstone punch that never happened: the *correction record* is the durable statement that it
 * no longer counts, and the calculation reads applied removals and leaves those events out of the
 * arithmetic. Inventing a compensating punch would put a time nobody stood at a door into the
 * event table, which is the one thing this table is for not doing (ADR-0052).
 */
export const writeCorrectionEvent = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  correction: CorrectionRequestState,
  now: Date,
): Promise<string | undefined> => {
  if (correction.proposedKind === undefined || correction.proposedOccurredAt === undefined) {
    return undefined;
  }

  const zone = await zoneFor(transaction, dependencies, {
    employmentId: correction.employmentId,
    onDate: correction.attendanceDate,
    tenantZone: await tenantZone(dependencies, correction.attendanceDate),
  });
  const event = recordTimeEvent({
    tenantId: currentTenant(),
    employmentId: correction.employmentId,
    kind: correction.proposedKind,
    source: 'correction',
    // Keyed on the correction, so applying the same approved correction twice converges on one
    // event rather than punching somebody in twice.
    idempotencyKey: `correction:${correction.id}`,
    reportedAt: correction.proposedOccurredAt,
    receivedAt: now,
    zone,
    // The day the correction is *for*, never the calendar date of the corrected time: a clock-out at
    // 06:00 that closes Monday's night shift belongs to Monday. Dating it by the clock put it on
    // Tuesday, and no correction could ever repair an overnight day (audit C-4).
    attendanceDate: correction.attendanceDate,
    // A correction states the time deliberately; there is no client clock here to distrust, and
    // applying the skew rule would silently move an amended punch to the moment it was approved.
    clockSkewToleranceSeconds: Number.MAX_SAFE_INTEGER,
    ...(correction.targetEventId === undefined
      ? {}
      : { supersedesEventId: correction.targetEventId }),
    note: correction.justification,
  });

  if (!event.ok) return undefined;

  const existing = await dependencies.stores.events.byKey(transaction, event.value.eventKey);

  if (existing !== undefined) return existing.id;
  await dependencies.stores.events.insert(transaction, event.value);
  return event.value.id;
};

export const markDayStale = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  correction: CorrectionRequestState,
  now: Date,
): Promise<void> => {
  const existing = await dependencies.stores.days.byDate(
    transaction,
    correction.employmentId,
    correction.attendanceDate,
  );

  if (existing === undefined) {
    const opened = AttendanceDay.open(
      {
        tenantId: currentTenant(),
        employmentId: correction.employmentId,
        attendanceDate: correction.attendanceDate,
        zone: await tenantZone(dependencies, correction.attendanceDate),
      },
      now,
    );

    await dependencies.stores.days.insert(transaction, opened.snapshot());
    return;
  }

  const day = AttendanceDay.rehydrate(existing);

  day.markStale(now);
  await dependencies.stores.days.update(transaction, day.snapshot(), existing.version);
};
