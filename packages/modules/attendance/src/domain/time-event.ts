import { createHash } from 'node:crypto';

import { uuidV7 } from '@work/kernel';

import { checkedText, checkedZone, definedOnly, type Metadata } from './attendance-aggregate.js';
import { accept, refuse, type AttendanceResult } from './attendance-rejection.js';
import {
  EVENT_KINDS,
  EVENT_SOURCES,
  isCivilDate,
  type EventKind,
  type EventSource,
} from './attendance-vocabulary.js';

/**
 * One raw time event, exactly as it was captured.
 *
 * A plain shape rather than an aggregate, because it has one invariant — **it never changes** — and
 * an aggregate with no state transitions is a class pretending to have behaviour. The invariant is
 * enforced structurally instead: the repository that stores these offers `insert` and reads, and no
 * `update`, no `softDelete` and no `restore`. A correction writes a *new* event carrying
 * `supersedesEventId`, and the original stays exactly as it was (ADR-0052).
 *
 * **Three timestamps, and they are not the same thing.** `reportedAt` is what the client claimed,
 * `receivedAt` is when the server accepted it, and `occurredAt` is the instant the domain treats as
 * authoritative. A mobile punch queued on an aeroplane and a turnstile with a drifting clock are
 * both ordinary; conflating the three loses the only evidence that either happened.
 */

export interface TimeEventState {
  readonly id: string;
  readonly tenantId: string;
  /** Employment's, by identifier and by foreign key. Attendance never references a Person. */
  readonly employmentId: string;
  readonly kind: EventKind;
  readonly source: EventSource;
  /** The originating system's own identifier, opaque. Stored and compared, never parsed. */
  readonly sourceReference?: string;
  readonly deviceReference?: string;
  readonly eventKey: string;
  readonly occurredAt: Date;
  readonly reportedAt: Date;
  readonly receivedAt: Date;
  readonly clockSkewSeconds: number;
  readonly capturedOffline: boolean;
  /** The zone resolved at ingestion, kept so a recalculation years later uses the zone that applied. */
  readonly zone: string;
  readonly attendanceDate: string;
  readonly supersedesEventId?: string;
  /** Punch location evidence, where a tenant enables capture. Not an authoritative work location. */
  readonly latitude?: number;
  readonly longitude?: number;
  readonly locationAccuracyMetres?: number;
  /**
   * The work site whose area the punch was checked inside (ADR-0084). When it is set, no
   * coordinates are kept: the owner chose to keep only which site it was (2 Dec 2026).
   */
  readonly workSiteId?: string;
  readonly note?: string;
  readonly importBatchId?: string;
  readonly metadata: Metadata;
  readonly version: number;
}

export interface RecordTimeEvent {
  readonly tenantId: string;
  readonly employmentId: string;
  readonly kind: EventKind;
  readonly source: EventSource;
  readonly sourceReference?: string;
  readonly deviceReference?: string;
  /** A client-supplied idempotency key. A mobile queue and an API caller should always send one. */
  readonly idempotencyKey?: string;
  readonly reportedAt: Date;
  readonly receivedAt: Date;
  readonly capturedOffline?: boolean;
  readonly zone: string;
  readonly attendanceDate: string;
  /** How far the client's clock may diverge before the server's receipt time is used instead. */
  readonly clockSkewToleranceSeconds: number;
  /**
   * How far back a punch captured offline, exported by a device or imported from a file is still
   * taken at its own time (audit C-1). Absent: the policy default, seven days.
   */
  readonly offlineBacklogHours?: number;
  /**
   * A reading a keyed fingerprint reader stored and the connector sent later (owner, 15 Dec 2026:
   * a registered, keyed device is trusted for when the finger was read). Only the fingerprint
   * connector's service sets it, and only with source `device`; its backlog is at least
   * {@link KEYED_DEVICE_BACKLOG_HOURS}, so a connector that was off for weeks still sends true times.
   */
  readonly keyedDevice?: boolean;
  readonly supersedesEventId?: string;
  readonly location?: PunchLocation;
  readonly workSiteId?: string;
  readonly note?: string;
  readonly importBatchId?: string;
  readonly metadata?: Metadata;
}

/**
 * Where a punch was made, when the tenant has enabled capture for that source.
 *
 * **This is evidence, not a work location and not a track.** There is no site to verify it against
 * — this product has no location model, and ADR-0041 explains why inventing one inside Attendance
 * would be worse than the gap. So there is no geofence verdict here, no radius and no permitted
 * site: a verdict with nothing behind it would be a claim (ADR-0055).
 *
 * One point, at the punch. Nothing in this module can hold a second point for the same event, and
 * nothing accepts a sequence of them.
 */
export interface PunchLocation {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyMetres?: number;
}

const NOTE_LIMIT = 1024;
const MAX_ACCURACY_METRES = 100_000;
const LATITUDE_LIMIT = 90;
const LONGITUDE_LIMIT = 180;
const MILLISECONDS_PER_SECOND = 1000;

export const recordTimeEvent = (request: RecordTimeEvent): AttendanceResult<TimeEventState> => {
  const shape = checkedShape(request);

  if (!shape.ok) return shape;

  const skewSeconds = Math.round(
    (request.reportedAt.getTime() - request.receivedAt.getTime()) / MILLISECONDS_PER_SECOND,
  );
  const occurredAt = occurredAtOf(request, skewSeconds);

  if (occurredAt === undefined) return refuse('event_too_old');

  const location = shape.value.location;

  return accept({
    id: uuidV7(request.receivedAt.getTime()),
    tenantId: request.tenantId,
    employmentId: request.employmentId,
    kind: request.kind,
    source: request.source,
    ...definedOnly({
      sourceReference: request.sourceReference,
      deviceReference: request.deviceReference,
      supersedesEventId: request.supersedesEventId,
      note: shape.value.note,
      importBatchId: request.importBatchId,
      workSiteId: request.workSiteId,
    }),
    ...locationFields(location),
    eventKey: eventKeyFor(request, occurredAt),
    occurredAt,
    reportedAt: request.reportedAt,
    receivedAt: request.receivedAt,
    clockSkewSeconds: skewSeconds,
    capturedOffline: request.capturedOffline ?? false,
    zone: shape.value.zone,
    attendanceDate: request.attendanceDate,
    metadata: request.metadata ?? {},
    version: 0,
  });
};

const DEFAULT_BACKLOG_HOURS = 168;
const SECONDS_PER_HOUR = 3600;

/**
 * Sources where the person punching also says *when* (security review H-1, 9 Dec 2026): a phone, a
 * browser or an API client. Their offline flag is the client's word, so the time is believed for a
 * day at most, and the calculation raises a blocking review for HR whenever it was used beyond the
 * tolerance. A device uploading its own records and a file import are not self-reported.
 */
const SELF_REPORTED: readonly EventSource[] = ['web', 'mobile', 'api'];
const SELF_REPORTED_BACKLOG_HOURS = 24;

/** Whether this event's own time was taken on the client's word beyond the tolerance. */
export const selfReportedLate = (
  event: Pick<TimeEventState, 'source' | 'capturedOffline' | 'clockSkewSeconds'>,
  toleranceSeconds: number,
): boolean =>
  event.capturedOffline &&
  SELF_REPORTED.includes(event.source) &&
  Math.abs(event.clockSkewSeconds) > toleranceSeconds;

/** Sixty-two days: the connector keeps unsent readings for thirty, and may be sent back a month. */
export const KEYED_DEVICE_BACKLOG_HOURS = 62 * 24;

const backlogHoursOf = (request: RecordTimeEvent): number => {
  const policy = request.offlineBacklogHours ?? DEFAULT_BACKLOG_HOURS;

  if (request.keyedDevice === true && request.source === 'device') {
    return Math.max(policy, KEYED_DEVICE_BACKLOG_HOURS);
  }

  return SELF_REPORTED.includes(request.source)
    ? Math.min(policy, SELF_REPORTED_BACKLOG_HOURS)
    : policy;
};

/**
 * Sources whose punches are, by their nature, delivered after the fact. A device is not one of
 * them: a reader online at the door whose clock drifts is the case the tolerance exists for. A device
 * uploading stored records says so with `capturedOffline`.
 */
const DELIVERED_LATER: readonly EventSource[] = ['import', 'manual', 'correction'];

/**
 * The instant the domain treats as when the punch happened.
 *
 * **A live punch** (web, mobile online, API): the client clock is not trusted beyond the
 * tolerance. Within it the reported instant is used, because it is closer to when the person stood
 * at the door; beyond it the server's receipt is used, and the day says so (`clock_skew`).
 *
 * **A punch delivered later** — captured offline (a phone, or a device uploading stored records),
 * imported from a file, or entered by HR — is *expected* to arrive late. Before the audit it was re-timed to the server's
 * receipt like a live one, so an offline clock-out became a clock-out at the moment of sync and an
 * import of yesterday's file produced punches today (audit C-1). Its own time is used now, as long as
 * it is not in the future beyond the tolerance and not older than the backlog. Older than the
 * backlog is refused by name rather than silently moved.
 */
const occurredAtOf = (request: RecordTimeEvent, skewSeconds: number): Date | undefined => {
  const tolerance = request.clockSkewToleranceSeconds;

  if (Math.abs(skewSeconds) <= tolerance) return request.reportedAt;

  const deliveredLater =
    request.capturedOffline === true || DELIVERED_LATER.includes(request.source);

  if (!deliveredLater || skewSeconds > tolerance) return request.receivedAt;

  const backlogSeconds = backlogHoursOf(request) * SECONDS_PER_HOUR;

  return -skewSeconds <= backlogSeconds ? request.reportedAt : undefined;
};

/** Whether the server's receipt stood in for a disbelieved client clock. */
export const wasTimedByServer = (
  event: Pick<TimeEventState, 'occurredAt' | 'reportedAt' | 'receivedAt'>,
): boolean =>
  event.occurredAt.getTime() === event.receivedAt.getTime() &&
  event.reportedAt.getTime() !== event.receivedAt.getTime();

/**
 * Punch location evidence, as columns — complete or absent.
 *
 * Extracted so the event constructor stays inside its complexity budget, and because the rule it
 * encodes is worth naming: half a coordinate is evidence of nothing, so latitude and longitude are
 * written together or not at all (ADR-0055).
 */
const locationFields = (
  location: PunchLocation | undefined,
): Partial<Pick<TimeEventState, 'latitude' | 'longitude' | 'locationAccuracyMetres'>> => {
  if (location === undefined) return {};

  return {
    latitude: location.latitude,
    longitude: location.longitude,
    ...definedOnly({ locationAccuracyMetres: location.accuracyMetres }),
  };
};

interface CheckedShape {
  readonly zone: string;
  readonly note?: string;
  readonly location?: PunchLocation;
}

const checkedShape = (request: RecordTimeEvent): AttendanceResult<CheckedShape> => {
  if (!EVENT_KINDS.includes(request.kind)) return refuse('event_kind_unknown');
  if (!EVENT_SOURCES.includes(request.source)) return refuse('event_source_unknown');
  if (!isCivilDate(request.attendanceDate)) {
    return refuse('date_malformed', { field: 'attendanceDate' });
  }

  const zone = checkedZone(request.zone);

  if (!zone.ok) return zone;

  const note = checkedText(request.note, 'note', NOTE_LIMIT);

  if (!note.ok) return note;

  const location = checkedLocation(request.location);

  if (!location.ok) return location;

  return accept({
    zone: zone.value,
    ...(note.value === undefined ? {} : { note: note.value }),
    ...(location.value === undefined ? {} : { location: location.value }),
  });
};

/** A coordinate is either complete and plausible or absent. Half a position is evidence of nothing. */
const checkedLocation = (
  location: PunchLocation | undefined,
): AttendanceResult<PunchLocation | undefined> => {
  if (location === undefined) return accept(undefined);
  if (!Number.isFinite(location.latitude) || Math.abs(location.latitude) > LATITUDE_LIMIT) {
    return refuse('location_malformed', { field: 'latitude' });
  }
  if (!Number.isFinite(location.longitude) || Math.abs(location.longitude) > LONGITUDE_LIMIT) {
    return refuse('location_malformed', { field: 'longitude' });
  }
  if (
    location.accuracyMetres !== undefined &&
    (!Number.isInteger(location.accuracyMetres) ||
      location.accuracyMetres < 0 ||
      location.accuracyMetres > MAX_ACCURACY_METRES)
  ) {
    return refuse('location_malformed', { field: 'accuracyMetres' });
  }
  return accept(location);
};

/**
 * The deduplication identity, and the whole of the ingestion path's idempotency.
 *
 * Three derivations, in order of how much the caller told us:
 *
 * 1. **A client-supplied idempotency key.** What a mobile offline queue and an API integration
 *    should always send, because only the client knows that its third attempt is the same punch as
 *    its first.
 * 2. **The source's own reference.** A device or an export file that carries a stable record
 *    identifier already answers the question; re-importing the file is then free.
 * 3. **A digest of what makes a punch what it is** — the employment, the kind, the instant, the
 *    source and the device. It deduplicates a device that resends, and deliberately does *not*
 *    deduplicate two genuine punches at the same instant from two different readers: those differ
 *    by device, both are recorded, and a `duplicate_punch` exception asks a human which is real.
 *
 * A digest rather than the concatenation, because the parts are caller-controlled and a column has
 * a length. Truncating a concatenation is how two different punches come to share a key.
 */
export const eventKeyFor = (request: RecordTimeEvent, occurredAt: Date): string => {
  // Keys are namespaced by employment and kind (audit H): before, a client key or a device record
  // reference reused for another employee, or for the clock-out after a clock-in, matched the first
  // punch and the second was silently answered "already recorded" and never stored.
  const scope = `${request.employmentId}:${request.kind}`;

  if (request.idempotencyKey !== undefined && request.idempotencyKey.trim() !== '') {
    return `k:${scope}:${digestOf(request.idempotencyKey.trim())}`;
  }
  if (request.sourceReference !== undefined && request.sourceReference.trim() !== '') {
    return `s:${request.source}:${scope}:${digestOf(request.sourceReference.trim())}`;
  }
  const parts = [
    request.employmentId,
    request.kind,
    occurredAt.toISOString(),
    request.source,
    request.deviceReference ?? '',
  ].join('|');

  return `d:${createHash('sha256').update(parts).digest('hex')}`;
};

const digestOf = (value: string): string =>
  createHash('sha256').update(value).digest('hex').slice(0, 32);

/** A correction's event, carrying the identifier of the one it replaces. The original is untouched. */
export const supersedingEvent = (
  request: RecordTimeEvent,
  supersedesEventId: string,
): AttendanceResult<TimeEventState> =>
  recordTimeEvent({ ...request, source: 'correction', supersedesEventId });
