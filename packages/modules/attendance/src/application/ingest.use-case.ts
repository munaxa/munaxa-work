import {
  success,
  type Command,
  type CommandHandler,
  type HandlerFailure,
  type Result,
  type Transaction,
} from '@work/kernel';

import {
  recordTimeEvent,
  type PunchLocation,
  type RecordTimeEvent,
  type TimeEventState,
} from '../domain/time-event.js';
import type { EventKind, EventSource } from '../domain/attendance-vocabulary.js';
import { civilDateAt } from '../domain/zoned-time.js';

import { conflicted, currentTenant, notFound, refusedBy } from './attendance-context.js';
import { attributedDate, policyFor, touchDay } from './ingest-support.js';
import { DEFAULT_ZONE, tenantZone, zoneFor } from './expectation-resolution.js';
import { noAttendanceAudience } from './attendance-audience-port.js';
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
  /** Set only by the fingerprint connector's service, with source `device` (15 Dec 2026). */
  readonly keyedDevice?: boolean;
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
    if (await recordsOwnTimeAfterTheFact(dependencies, command)) {
      return refusedBy<EventRecorded>({
        reason: 'own_punch_after_the_fact',
        messageKey: 'attendance.rejection.own_punch_after_the_fact',
      });
    }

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

/**
 * Nobody enters or imports their own punches (security review M-1, 9 Dec 2026). A manual or
 * imported punch is taken at its own time, days back; for one's own employment that would skip the
 * correction flow and the rule that nobody approves their own day. One's own punches come through
 * the self-service punch, which is a live (or briefly offline, then reviewed) one.
 */
const recordsOwnTimeAfterTheFact = async (
  dependencies: AttendanceDependencies,
  command: RecordEventCommand,
): Promise<boolean> => {
  if (command.source !== 'manual' && command.source !== 'import') return false;

  const own = await (dependencies.audience ?? noAttendanceAudience).ownEmployment();

  return own !== undefined && own === command.employmentId;
};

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
    ...keyedOf(command),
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

/** Only a fingerprint connector's reading, and only as `device` (15 Dec 2026). */
const keyedOf = (command: RecordEventCommand): Pick<RecordTimeEvent, 'keyedDevice'> =>
  command.keyedDevice === true && command.source === 'device' ? { keyedDevice: true } : {};
