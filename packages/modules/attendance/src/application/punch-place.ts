import { accept, type AttendanceResult } from '../domain/attendance-rejection.js';
import type { PunchLocation } from '../domain/time-event.js';
import { checkPunchPlace, type PunchPlace, type WorkSiteState } from '../domain/work-site.js';
import { civilDateAt } from '../domain/zoned-time.js';

import type { AttendanceDependencies } from './attendance-dependencies.js';
import { DEFAULT_ZONE, tenantZone, zoneFor } from './expectation-resolution.js';

/** Where an own punch was made: a work site, nowhere in particular, or at home on an approved day. */
export interface OwnPunchPlace extends PunchPlace {
  /** An approved day of work from home: no site, and no location kept. */
  readonly remote?: true;
}

/**
 * The site check for the employee's own punch, with one way past it (owner, 8 Dec 2026): on a day
 * of work from home that was approved, a punch outside every site (or with no reading at all) is
 * taken, and no location is kept. Any other punch is checked exactly as before.
 */
export const placeOfOwnPunch = async (
  dependencies: AttendanceDependencies,
  employmentId: string,
  punch: { readonly location?: PunchLocation; readonly reportedAt?: Date },
): Promise<AttendanceResult<OwnPunchPlace>> => {
  const checked = await dependencies.unitOfWork.execute(async (transaction) => {
    const place = checkPunchPlace(
      await dependencies.stores.workSites.all(transaction),
      await dependencies.stores.siteRules.forEmployment(transaction, employmentId),
      punch.location,
    );

    if (place.ok) return { place };
    const at = punch.reportedAt ?? dependencies.clock.now();
    const fallback = await tenantZone(dependencies, civilDateAt(at, DEFAULT_ZONE));
    const zone = await zoneFor(transaction, dependencies, {
      employmentId,
      onDate: civilDateAt(at, fallback),
      tenantZone: fallback,
    });

    return { place, onDate: civilDateAt(at, zone) };
  });

  if (checked.place.ok || checked.onDate === undefined) return checked.place;
  // Asked outside the transaction: Leave runs its own.
  const remote = await dependencies.leave.remoteWorkOn(employmentId, checked.onDate);

  return remote ? accept({ remote: true }) : checked.place;
};

/**
 * What a punch keeps about where it was made: the site, when the area check matched one, and
 * otherwise the coarsened location, when the phone sent one. Never both.
 */
export const evidenceOf = (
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
