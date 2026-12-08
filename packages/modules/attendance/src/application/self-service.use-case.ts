import {
  success,
  type Command,
  type CommandHandler,
  type HandlerFailure,
  type Query,
  type QueryHandler,
  type Result,
  type Transaction,
  type ValidationFailure,
} from '@work/kernel';

import { civilDateAt } from '../domain/zoned-time.js';

import { conflicted, refusedBy } from './attendance-context.js';
import { noAttendanceAudience } from './attendance-audience-port.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import { AttendancePermissions } from './attendance-permissions.js';
import { DEFAULT_ZONE, zoneFor } from './expectation-resolution.js';
import { recordEventHandler, type EventRecorded } from './ingest.use-case.js';
import { recalculateDayNow } from './recalculate.use-case.js';
import type { PunchLocation } from '../domain/time-event.js';
import { checkPunchPlace, sitesFor, type WorkSiteState } from '../domain/work-site.js';
import {
  currentPunches,
  MAX_OWN_RANGE_DAYS,
  OWN_EVENT_KINDS,
  OWN_PUNCH_PURPOSES,
  ownDayView,
  withPunchTimes,
  type OwnDayView,
  ownRange,
  purposeField,
  purposeMetadata,
  shiftDate,
  type OwnAttendanceView,
  type OwnEventKind,
  type OwnPunchPurpose,
} from './self-service-views.js';

/**
 * An employee's own attendance: their days, today's punches, and clocking in and out (Phase 18,
 * the Munaxa Work mobile app).
 *
 * **Nothing here accepts an employment.** Whose time it is comes from the authenticated
 * membership, resolved on the server to its primary employment (`AttendanceAudiencePort`). A
 * caller with no linked employment reads nothing and records nothing.
 *
 * The punch goes through the same ingestion as a clock or an administrator's entry, so the
 * domain's rules hold unchanged: the client's clock is never trusted beyond the tenant's skew
 * tolerance, the divergence is stored, and an ended employment is refused. Two things are narrower
 * than `attendance.record-event`:
 *
 * - the source is always `mobile`, and only `clock_in` and `clock_out` are offered;
 * - the client's retry key is namespaced by the caller's own employment, so a key another employee
 *   used can never return their punch (`alreadyRecorded`) to this caller.
 *
 * Reads leave out device evidence and coordinates, which `attendance.read-own` does not cover.
 * The app may send where the phone was (`location`). Where no work site applies it is stored,
 * coarsened, as the punch's evidence through the same validation as any other source, and the
 * employee's own reads never return it.
 *
 * **Where the company has work sites, the punch must be made inside one (ADR-0084).** Checked here,
 * on the server, before ingestion: a punch with no location, or outside every site this person may
 * use, is refused (`location_required`, `outside_work_site`) and nothing is recorded. Checked
 * against the location exactly as the phone sent it. A punch that passes keeps only which site it
 * was made at and no coordinates (owner decision 2 Dec 2026, "keep only the site name").
 */

export interface ReadMyAttendance extends Query {
  readonly queryName: 'attendance.my-attendance';
  readonly fromDate?: string;
  readonly toDate?: string;
}

export interface RecordMyPunch extends Command {
  readonly commandName: 'attendance.record-own-punch';
  readonly kind: OwnEventKind;
  /** What a clock-in or clock-out was for; ordinary work when absent. Never with a break. */
  readonly purpose?: OwnPunchPurpose;
  /** The app's own key for this tap, so a retry never records it twice. */
  readonly clientKey: string;
  readonly reportedAt?: Date;
  readonly capturedOffline?: boolean;
  /**
   * Where the phone was, when the person allowed the app to tell. Kept on the punch as evidence.
   * Where the company has work sites it is also checked (ADR-0084): without it, or outside the
   * area, the punch is refused.
   */
  readonly location?: PunchLocation;
}

/** A client key: letters, digits and dashes, as a UUID is. Bounded, so it carries nothing else. */
export const CLIENT_KEY_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/** The punch's own checks, beside the transport's: a command can reach the dispatcher otherwise. */
export const validateOwnPunch = (command: RecordMyPunch): readonly ValidationFailure[] => [
  ...((OWN_EVENT_KINDS as readonly string[]).includes(command.kind)
    ? []
    : [{ field: 'kind', message: 'clock_in, clock_out, break_start or break_end' }]),
  ...(command.purpose === undefined ||
  ((OWN_PUNCH_PURPOSES as readonly string[]).includes(command.purpose) &&
    (command.kind === 'clock_in' || command.kind === 'clock_out'))
    ? []
    : [
        { field: 'purpose', message: 'work, hourly_leave or overtime, with clock_in or clock_out' },
      ]),
  ...(typeof command.clientKey === 'string' && CLIENT_KEY_PATTERN.test(command.clientKey)
    ? []
    : [{ field: 'clientKey', message: '8 to 64 letters, digits or dashes' }]),
];

const ownEmployment = (dependencies: AttendanceDependencies): Promise<string | undefined> =>
  (dependencies.audience ?? noAttendanceAudience).ownEmployment();

const todayFor = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
): Promise<{ readonly today: string; readonly zone: string }> => {
  const now = dependencies.clock.now();
  const zone = await zoneFor(transaction, dependencies, {
    employmentId: own,
    onDate: civilDateAt(now, DEFAULT_ZONE),
    tenantZone: DEFAULT_ZONE,
  });

  return { today: civilDateAt(now, zone), zone };
};

const unlinked = (today: string): OwnAttendanceView => ({
  linked: false,
  today,
  zone: DEFAULT_ZONE,
  fromDate: today,
  toDate: today,
  days: [],
  recentPunches: [],
  locationRequired: false,
});

const readOwn = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  own: string,
  query: ReadMyAttendance,
): Promise<OwnAttendanceView> => {
  const { today, zone } = await todayFor(transaction, dependencies, own);
  const range = ownRange(today, query.fromDate, query.toDate);
  const found = await dependencies.stores.days.search(transaction, {
    employmentId: own,
    fromDate: range.fromDate,
    toDate: range.toDate,
    limit: MAX_OWN_RANGE_DAYS,
    offset: 0,
  });
  const yesterday = shiftDate(today, -1);
  const events = [
    ...(await dependencies.stores.events.forDay(transaction, own, yesterday)),
    ...(await dependencies.stores.events.forDay(transaction, own, today)),
  ];
  // Re-checked rather than trusted: an access decision should not rest on a store filter.
  const owned = found.items
    .filter((day) => day.employmentId === own)
    .sort((left, right) => left.attendanceDate.localeCompare(right.attendanceDate));
  const days: OwnDayView[] = [];
  for (const day of owned) {
    days.push(
      day.calculatedAt === undefined
        ? withPunchTimes(
            ownDayView(day),
            currentPunches(
              await dependencies.stores.events.forDay(transaction, own, day.attendanceDate),
              own,
            ),
          )
        : ownDayView(day),
    );
  }

  const sites = await dependencies.stores.workSites.all(transaction);
  const rule = await dependencies.stores.siteRules.forEmployment(transaction, own);

  return {
    linked: true,
    today,
    zone,
    ...range,
    days,
    recentPunches: currentPunches(events, own),
    locationRequired: sitesFor(sites, rule).length > 0,
  };
};

export const readMyAttendanceHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<ReadMyAttendance, OwnAttendanceView> => ({
  queryName: 'attendance.my-attendance',
  permission: AttendancePermissions.readOwn,

  handle: async (query) => {
    const own = await ownEmployment(dependencies);

    if (own === undefined) {
      return success(unlinked(civilDateAt(dependencies.clock.now(), DEFAULT_ZONE)));
    }
    const view = await dependencies.unitOfWork.execute((transaction) =>
      readOwn(transaction, dependencies, own, query),
    );

    return success(view);
  },
});

/** What the app is told after a punch: never the employment, never device evidence. */
export interface OwnPunchRecorded {
  readonly kind: string;
  readonly purpose?: OwnPunchPurpose;
  readonly occurredAt: Date;
  readonly attendanceDate: string;
  readonly alreadyRecorded: boolean;
  readonly clockSkewSeconds: number;
}

export const recordMyPunchHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<RecordMyPunch, OwnPunchRecorded> => {
  const ingestion = recordEventHandler(dependencies);

  return {
    commandName: 'attendance.record-own-punch',
    permission: AttendancePermissions.eventRecordOwn,
    validate: validateOwnPunch,

    handle: async (command): Promise<Result<OwnPunchRecorded, HandlerFailure>> => {
      const own = await ownEmployment(dependencies);

      if (own === undefined) return conflicted('no_own_employment');

      const place = await dependencies.unitOfWork.execute(async (transaction) =>
        checkPunchPlace(
          await dependencies.stores.workSites.all(transaction),
          await dependencies.stores.siteRules.forEmployment(transaction, own),
          command.location,
        ),
      );

      if (!place.ok) return refusedBy(place.error);

      const recorded: Result<EventRecorded, HandlerFailure> = await ingestion.handle({
        commandName: 'attendance.record-event',
        employmentId: own,
        kind: command.kind,
        source: 'mobile',
        idempotencyKey: `own:${own}:${command.clientKey}`,
        ...(command.reportedAt === undefined ? {} : { reportedAt: command.reportedAt }),
        ...(command.capturedOffline === undefined
          ? {}
          : { capturedOffline: command.capturedOffline }),
        ...evidenceOf(place.value.site, command.location),
        ...purposeMetadata(command.purpose),
      });

      if (!recorded.ok) return recorded;
      // The key is namespaced by employment, so this cannot differ; checked anyway, because the
      // wrong answer here is somebody else's punch.
      if (recorded.value.employmentId !== own) return conflicted('event_race_lost');
      if (!recorded.value.alreadyRecorded) {
        await recalculateOwnDay(dependencies, own, recorded.value.attendanceDate);
      }

      return success({
        kind: command.kind,
        ...purposeField(command.purpose),
        occurredAt: recorded.value.occurredAt,
        attendanceDate: recorded.value.attendanceDate,
        alreadyRecorded: recorded.value.alreadyRecorded,
        clockSkewSeconds: recorded.value.clockSkewSeconds,
      });
    },
  };
};

/**
 * The punch's day is worked out at once, so "My attendance" shows the times straight after a clock
 * in or out (owner test, 8 Dec 2026). In its own transaction, after the punch committed, and never
 * in the punch's way: a failure leaves the day marked stale for the reconciliation, as before.
 */
const recalculateOwnDay = async (
  dependencies: AttendanceDependencies,
  own: string,
  attendanceDate: string,
): Promise<void> => {
  try {
    await dependencies.unitOfWork.execute((transaction) =>
      recalculateDayNow(transaction, dependencies, own, attendanceDate),
    );
  } catch {
    // The punch is recorded; the day is calculated by the next reconciliation instead.
  }
};

/**
 * What a punch keeps about where it was made: the site, when the area check matched one, and
 * otherwise the coarsened location, when the phone sent one. Never both.
 */
const evidenceOf = (
  site: WorkSiteState | undefined,
  location: PunchLocation | undefined,
): { readonly workSiteId: string } | { readonly location: PunchLocation } | object => {
  if (site !== undefined) return { workSiteId: site.id };
  return location === undefined ? {} : { location: ownLocation(location) };
};

/** Only the three fields a punch location has: nothing else the app sent is carried into the row. */
/**
 * Four decimal places, about 11 metres: enough to show which site a punch was made at, no finer
 * than a phone's own accuracy, and not a trace of exactly where somebody stood. A value that is not
 * a finite number is passed on unchanged, so the domain's own check refuses it.
 */
const coarse = (degrees: number): number =>
  Number.isFinite(degrees) ? Math.round(degrees * 10_000) / 10_000 : degrees;

const ownLocation = (location: PunchLocation): PunchLocation => ({
  latitude: coarse(location.latitude),
  longitude: coarse(location.longitude),
  ...(location.accuracyMetres === undefined ? {} : { accuracyMetres: location.accuracyMetres }),
});
