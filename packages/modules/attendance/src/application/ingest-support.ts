import type { Transaction } from '@work/kernel';

import { AttendanceDay } from '../domain/attendance-day.js';
import type { RecordTimeEvent } from '../domain/time-event.js';
import { INERT_POLICY, policyOn, type PolicyState } from '../domain/attendance-policy.js';
import { addDays, isExpectedToWork, type EventKind } from '../domain/attendance-vocabulary.js';
import { live } from '../domain/pairing.js';
import { civilDateAt, minutesBetween, shiftBoundsOn } from '../domain/zoned-time.js';

import { currentTenant } from './attendance-context.js';
import { resolveExpectation } from './expectation-resolution.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import type { RecordEventCommand } from './ingest.use-case.js';

/**
 * What recording a punch needs besides the insert: which date it belongs to (an overnight shift
 * keeps its morning punches), the policy figures in force, the optional fields, and the day it
 * opens or marks. Split from `ingest.use-case.ts` for size.
 */

/** How long after an overnight shift's end a closing punch still belongs to it. */
const OVERNIGHT_TAIL_MINUTES = 240;

/**
 * The attendance date a punch belongs to (audit C-4, F1).
 *
 * Before the audit every punch went to its calendar date, so a 22:00–06:00 shift became a clock-in
 * with no clock-out on Monday and a clock-out with no clock-in on Tuesday — two blocking exceptions
 * that no correction could repair, because a corrected punch was dated the same way.
 *
 * A punch goes to the **previous** date when either:
 *
 * - the previous date runs a shift that crosses midnight, and the punch falls inside it (a closing
 *   punch up to four hours after its end; a clock-in only while the shift is still running); or
 * - the previous date has a clock-in still open, within the policy's longest interval, and this
 *   punch is not a new clock-in — somebody without a schedule working through midnight.
 */
export const attributedDate = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  punch: {
    readonly employmentId: string;
    readonly kind: EventKind;
    readonly occurredAt: Date;
    readonly zone: string;
    readonly maxIntervalMinutes: number;
  },
): Promise<string> => {
  const calendarDate = civilDateAt(punch.occurredAt, punch.zone);
  const previous = addDays(calendarDate, -1);

  if (await insidePreviousNight(transaction, dependencies, punch, previous)) return previous;
  if (punch.kind === 'clock_in') return calendarDate;
  return (await continuesOpenClockIn(transaction, dependencies, punch, previous))
    ? previous
    : calendarDate;
};

type Punch = Parameters<typeof attributedDate>[2];

/** The previous date runs a shift through midnight, and this punch falls inside it. */
const insidePreviousNight = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  punch: Punch,
  previous: string,
): Promise<boolean> => {
  const resolved = await resolveExpectation(transaction, dependencies, {
    employmentId: punch.employmentId,
    attendanceDate: previous,
  });
  const shift = resolved?.expectation.shift;

  if (resolved === undefined || shift === undefined || !shift.crossesMidnight) return false;

  const entry = resolved.expectation.rosterEntry;
  const working =
    entry === undefined ? resolved.expectation.dayKind === 'working' : isExpectedToWork(entry.kind);
  const { endAt } = shiftBoundsOn(previous, shift.startLocal, shift.endLocal, resolved.zone);
  const tail = punch.kind === 'clock_in' ? 0 : OVERNIGHT_TAIL_MINUTES * 60_000;

  return working && punch.occurredAt.getTime() < endAt.getTime() + tail;
};

/** The previous date ends on a clock-in still open, recently enough to be the same stretch of work. */
const continuesOpenClockIn = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  punch: Punch,
  previous: string,
): Promise<boolean> => {
  const earlier = live(
    await dependencies.stores.events.forDay(transaction, punch.employmentId, previous),
  );
  const last = earlier[earlier.length - 1];

  if (last === undefined || last.kind === 'clock_out') return false;

  const openSince = [...earlier].reverse().find((event) => event.kind === 'clock_in');

  return (
    openSince !== undefined &&
    minutesBetween(openSince.occurredAt, punch.occurredAt) <= punch.maxIntervalMinutes
  );
};

export const optional = (
  command: RecordEventCommand,
): Partial<
  Pick<
    RecordTimeEvent,
    | 'idempotencyKey'
    | 'sourceReference'
    | 'deviceReference'
    | 'capturedOffline'
    | 'location'
    | 'workSiteId'
    | 'note'
    | 'importBatchId'
    | 'metadata'
  >
> => ({
  ...(command.idempotencyKey === undefined ? {} : { idempotencyKey: command.idempotencyKey }),
  ...(command.sourceReference === undefined ? {} : { sourceReference: command.sourceReference }),
  ...(command.deviceReference === undefined ? {} : { deviceReference: command.deviceReference }),
  ...(command.capturedOffline === undefined ? {} : { capturedOffline: command.capturedOffline }),
  ...(command.location === undefined ? {} : { location: command.location }),
  ...(command.workSiteId === undefined ? {} : { workSiteId: command.workSiteId }),
  ...(command.note === undefined ? {} : { note: command.note }),
  ...(command.importBatchId === undefined ? {} : { importBatchId: command.importBatchId }),
  ...(command.metadata === undefined ? {} : { metadata: command.metadata }),
});

/**
 * Opens the day if it does not exist, and marks it as needing recalculation either way.
 *
 * **In the same transaction as the event.** A mark written afterwards is the mark that will be
 * missing for exactly the day whose events arrived during a deployment, and the reconciliation
 * query would then never find it (ADR-0053).
 */
export const touchDay = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  day: { readonly employmentId: string; readonly attendanceDate: string; readonly zone: string },
  now: Date,
): Promise<void> => {
  const { employmentId, attendanceDate, zone } = day;
  const existing = await dependencies.stores.days.byDate(transaction, employmentId, attendanceDate);

  if (existing === undefined) {
    const opened = AttendanceDay.open(
      { tenantId: currentTenant(), employmentId, attendanceDate, zone },
      now,
    );

    await dependencies.stores.days.insert(transaction, opened.snapshot());
    return;
  }

  const opened = AttendanceDay.rehydrate(existing);

  opened.markStale(now);
  await dependencies.stores.days.update(transaction, opened.snapshot(), existing.version);
};

/**
 * The policy figures ingestion needs: the clock tolerance and the offline backlog.
 *
 * From the policy in force on the date, so a tenant that tightens it does so from a date rather
 * than retroactively. With no policy configured the inert values apply — zero tolerance would make
 * every device with a second of drift produce an event on the server's clock instead of the punch's.
 */
export const policyFor = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  attendanceDate: string,
): Promise<
  Pick<PolicyState, 'clockSkewToleranceSeconds' | 'offlineBacklogHours' | 'maxIntervalMinutes'>
> => {
  const policies = await dependencies.stores.policies.published(transaction);

  return policyOn(policies, attendanceDate) ?? INERT_POLICY;
};
