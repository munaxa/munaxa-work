import {
  success,
  type Command,
  type CommandHandler,
  type HandlerFailure,
  type Result,
  type Transaction,
} from '@work/kernel';

import { AttendanceDay } from '../domain/attendance-day.js';
import {
  recordTimeEvent,
  type PunchLocation,
  type RecordTimeEvent,
  type TimeEventState,
} from '../domain/time-event.js';
import { INERT_POLICY, policyOn, type PolicyState } from '../domain/attendance-policy.js';
import {
  addDays,
  isExpectedToWork,
  type EventKind,
  type EventSource,
} from '../domain/attendance-vocabulary.js';
import { live } from '../domain/pairing.js';
import { civilDateAt, minutesBetween, shiftBoundsOn } from '../domain/zoned-time.js';

import { conflicted, currentTenant, notFound, refusedBy } from './attendance-context.js';
import { DEFAULT_ZONE, resolveExpectation, tenantZone, zoneFor } from './expectation-resolution.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';

/**
 * Recording a time event, idempotently.
 *
 * **This is the phase's central reliability property**, and it is the same shape Phase 7 proved:
 * a read against the deduplication key, an insert, and a database constraint that decides the race.
 * A device retry, a mobile offline queue flushing twice and a re-run import all converge on one
 * row; two concurrent submissions race on `attendance_time_event_key`, the loser reads the winner,
 * and both callers get the same event identifier back (ADR-0053).
 *
 * A repeat is a **success** carrying `alreadyRecorded: true`, never a `409`. A retry that fails is
 * not an idempotent endpoint, and a punch clock will retry.
 *
 * Two things happen besides the insert, both in the same transaction:
 *
 * - The **attendance date is resolved in a real zone**, never by truncating a UTC instant. A punch
 *   at 02:00 in Riyadh belongs to that date, not to the UTC day before it.
 * - The **day is opened and marked stale**. Ingestion creates the day rather than the calculator,
 *   because a day that only exists once somebody has calculated it is a day the reconciliation
 *   query cannot find when the calculation never ran.
 */

export interface RecordEventCommand extends Command {
  readonly commandName: 'attendance.record-event';
  readonly employmentId: string;
  readonly kind: EventKind;
  readonly source: EventSource;
  /** Send one from any client that may retry. Only the client knows its third attempt is its first. */
  readonly idempotencyKey?: string;
  readonly sourceReference?: string;
  readonly deviceReference?: string;
  /** What the client says. Defaults to now; never trusted beyond the policy's tolerance. */
  readonly reportedAt?: Date;
  readonly capturedOffline?: boolean;
  readonly location?: PunchLocation;
  readonly workSiteId?: string;
  readonly note?: string;
  readonly importBatchId?: string;
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface EventRecorded {
  readonly eventId: string;
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly occurredAt: Date;
  readonly zone: string;
  /** False when this request created it; true when an earlier one had. Both are successes. */
  readonly alreadyRecorded: boolean;
  readonly clockSkewSeconds: number;
}

export const recordEventHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<RecordEventCommand, EventRecorded> => ({
  commandName: 'attendance.record-event',
  permission: AttendancePermissions.eventRecord,

  handle: async (command) => {
    const recorded = await dependencies.unitOfWork.execute((transaction) =>
      ingestOnce(transaction, dependencies, command),
    );

    if (recorded.ok || recorded.error.kind !== 'conflict') return recorded;
    if (recorded.error.reason !== 'event_race_lost') return recorded;

    // The race: another submission committed the same key between this one's read and its insert,
    // and the unique index refused the second row. Re-reading converges on the winner, which is
    // what makes a retrying punch clock safe rather than a source of duplicates.
    return dependencies.unitOfWork.execute((transaction) =>
      readExisting(transaction, dependencies, command),
    );
  },
});

/** The event as this request would record it, with the zone and the date it belongs to. */
interface Prepared {
  readonly event: TimeEventState;
  readonly zone: string;
}

const prepare = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  command: RecordEventCommand,
  now: Date,
): Promise<Result<Prepared, HandlerFailure> | 'employment_missing' | 'employment_ended'> => {
  const reportedAt = command.reportedAt ?? now;
  const fallbackZone = await tenantZone(dependencies, civilDateAt(reportedAt, DEFAULT_ZONE));
  const provisionalDate = civilDateAt(reportedAt, fallbackZone);
  const employment = await dependencies.employment.find(command.employmentId, provisionalDate);

  if (employment === undefined) return 'employment_missing';
  // An employment that had already ended is not somebody at work. Refused by name rather than
  // dropped, because a reader that keeps sending punches for a departed employee is an operational
  // fact somebody should see.
  if (employment.endDate !== undefined && provisionalDate > employment.endDate) {
    return 'employment_ended';
  }

  const zone = await zoneFor(transaction, dependencies, {
    employmentId: command.employmentId,
    onDate: provisionalDate,
    tenantZone: fallbackZone,
  });
  const policy = await policyFor(transaction, dependencies, civilDateAt(reportedAt, zone));
  const recorded = recordTimeEvent({
    tenantId: currentTenant(),
    employmentId: command.employmentId,
    kind: command.kind,
    source: command.source,
    ...optional(command),
    reportedAt,
    receivedAt: now,
    zone,
    attendanceDate: provisionalDate,
    clockSkewToleranceSeconds: policy.clockSkewToleranceSeconds,
    offlineBacklogHours: policy.offlineBacklogHours,
  });

  if (!recorded.ok) return refusedBy(recorded.error);

  // The date comes from when the punch *happened*, never from what the client reported when its
  // clock was disbelieved, and an overnight shift keeps its morning punches (audit C-1, C-4).
  const attendanceDate = await attributedDate(transaction, dependencies, {
    employmentId: command.employmentId,
    kind: command.kind,
    occurredAt: recorded.value.occurredAt,
    zone,
    maxIntervalMinutes: policy.maxIntervalMinutes,
  });

  return success({ event: { ...recorded.value, attendanceDate }, zone });
};

const ingestOnce = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  command: RecordEventCommand,
): Promise<Result<EventRecorded, HandlerFailure>> => {
  const now = dependencies.clock.now();
  const prepared = await prepare(transaction, dependencies, command, now);

  if (prepared === 'employment_missing') return notFound<EventRecorded>('employment');
  if (prepared === 'employment_ended') return conflicted('employment_ended');
  if (!prepared.ok) return prepared;

  const { event, zone } = prepared.value;
  const existing = await dependencies.stores.events.byKey(transaction, event.eventKey);

  if (existing !== undefined) return success(recordedFrom(existing, true));

  try {
    await dependencies.stores.events.insert(transaction, event);
  } catch (error: unknown) {
    if (!isUniqueViolation(error)) throw error;
    return conflicted('event_race_lost');
  }
  await touchDay(
    transaction,
    dependencies,
    { employmentId: event.employmentId, attendanceDate: event.attendanceDate, zone },
    now,
  );
  return success(recordedFrom(event, false));
};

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
const attributedDate = async (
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

const optional = (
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
const touchDay = async (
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
const policyFor = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  attendanceDate: string,
): Promise<
  Pick<PolicyState, 'clockSkewToleranceSeconds' | 'offlineBacklogHours' | 'maxIntervalMinutes'>
> => {
  const policies = await dependencies.stores.policies.published(transaction);

  return policyOn(policies, attendanceDate) ?? INERT_POLICY;
};

const readExisting = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  command: RecordEventCommand,
): Promise<Result<EventRecorded, HandlerFailure>> => {
  const prepared = await prepare(transaction, dependencies, command, dependencies.clock.now());

  if (prepared === 'employment_missing') return notFound<EventRecorded>('employment');
  if (prepared === 'employment_ended') return conflicted('employment_ended');
  if (!prepared.ok) return prepared;

  const existing = await dependencies.stores.events.byKey(
    transaction,
    prepared.value.event.eventKey,
  );

  if (existing === undefined) return conflicted('event_race_lost');
  return success(recordedFrom(existing, true));
};

const recordedFrom = (
  event: {
    readonly id: string;
    readonly employmentId: string;
    readonly attendanceDate: string;
    readonly occurredAt: Date;
    readonly zone: string;
    readonly clockSkewSeconds: number;
  },
  alreadyRecorded: boolean,
): EventRecorded => ({
  eventId: event.id,
  employmentId: event.employmentId,
  attendanceDate: event.attendanceDate,
  occurredAt: event.occurredAt,
  zone: event.zone,
  alreadyRecorded,
  clockSkewSeconds: event.clockSkewSeconds,
});

/**
 * PostgreSQL's unique-violation SQLSTATE, recognised without importing the driver.
 *
 * `23505` is the code, and reading it from an unknown rather than importing `pg` keeps the
 * application layer free of the database driver — which is the layer rule, and also what lets the
 * in-memory store raise the same error so the race branch is exercised without a database.
 */
export const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { readonly code?: unknown }).code === '23505';
