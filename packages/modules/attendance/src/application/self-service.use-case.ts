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
import { DEFAULT_ZONE, tenantZone, zoneFor } from './expectation-resolution.js';
import { recordEventHandler, type EventRecorded } from './ingest.use-case.js';
import { ownDaysOf, recalculateOwnDay } from './own-day-now.js';
import { evidenceOf, placeOfOwnPunch } from './punch-place.js';
import type { PunchLocation } from '../domain/time-event.js';
import { sitesFor } from '../domain/work-site.js';
import {
  currentPunches,
  MAX_OWN_RANGE_DAYS,
  OWN_EVENT_KINDS,
  OWN_PUNCH_PURPOSES,
  ownRange,
  purposeField,
  purposeMetadata,
  shiftDate,
  withPunctuality,
  type OwnAttendanceView,
  type OwnEventKind,
  type OwnPunchPurpose,
} from './self-service-views.js';
import { ownOpenStretch } from './own-open-stretch.js';
import {
  ownMissedPunches,
  ownPunctuality,
  ownRecentFixes,
  ownRequestsAndAllowance,
} from './own-missed-punches.js';

/**
 * An employee's own attendance: their days, today's punches, and clocking in and out (Phase 18,
 * the Munaxa Work mobile app).
 *
 * **Nothing here accepts an employment.** Whose time it is comes from the authenticated
 * membership, resolved on the server to its primary employment (`AttendanceAudiencePort`). A
 * caller with no linked employment reads nothing and records nothing.
 *
 * The punch goes through the same ingestion as a clock or an administrator's entry, so the
 * domain's rules hold unchanged and an ended employment is refused. The punch takes the server's
 * own time: the phone's clock is not used, and a punch saved offline and sent later is refused
 * (owner, 10 Dec 2026). Two things are narrower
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
  /** Still read from older apps, never used: the punch takes the server's time (10 Dec 2026). */
  readonly reportedAt?: Date;
  /** `true` is refused: no punching offline (owner, 10 Dec 2026). */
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
  const fallback = await tenantZone(dependencies, civilDateAt(now, DEFAULT_ZONE));
  const zone = await zoneFor(transaction, dependencies, {
    employmentId: own,
    onDate: civilDateAt(now, fallback),
    tenantZone: fallback,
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
  const days = withPunctuality(
    await ownDaysOf(transaction, dependencies, own, found.items),
    await ownPunctuality(transaction, dependencies, own, range),
    own,
  );

  const sites = await dependencies.stores.workSites.all(transaction);
  const rule = await dependencies.stores.siteRules.forEmployment(transaction, own);
  return {
    linked: true,
    today,
    zone,
    ...range,
    days,
    recentPunches: currentPunches(events, own),
    ...(await ownOpenStretch(transaction, dependencies, own, zone)),
    locationRequired: sitesFor(sites, rule).length > 0,
    missedPunches: await ownMissedPunches(transaction, dependencies, own, today),
    recentFixes: await ownRecentFixes(transaction, dependencies, own, today),
    ...(await ownRequestsAndAllowance(transaction, dependencies, own, today, zone)),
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

    // An approved day at home: the app neither asks for the location nor blocks a punch without it.
    if (view.locationRequired && (await dependencies.leave.remoteWorkOn(own, view.today))) {
      return success({ ...view, locationRequired: false, workFromHomeToday: true });
    }
    return success(view);
  },
});

/** A punch made with no connection and sent later (owner, 10 Dec 2026: not accepted). */
export const offlinePunchRefused = {
  reason: 'offline_punch_not_accepted',
  messageKey: 'attendance.rejection.offline_punch_not_accepted',
} as const;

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
      // Owner, 10 Dec 2026: no punching offline. A punch saved on a phone with no connection and
      // sent later is refused, whatever time it says; a missed punch goes to HR as a request.
      if (command.capturedOffline === true) return refusedBy(offlinePunchRefused);

      const own = await ownEmployment(dependencies);

      if (own === undefined) return conflicted('no_own_employment');

      const place = await placeOfOwnPunch(dependencies, own, command);

      if (!place.ok) return refusedBy(place.error);

      const recorded: Result<EventRecorded, HandlerFailure> = await ingestion.handle({
        commandName: 'attendance.record-event',
        employmentId: own,
        kind: command.kind,
        source: 'mobile',
        idempotencyKey: `own:${own}:${command.clientKey}`,
        // The server's own clock only (owner, 10 Dec 2026): the phone's time is never taken.
        // At home on an approved day: no site, and where the phone was is not kept.
        ...(place.value.remote === true ? {} : evidenceOf(place.value.site, command.location)),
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
