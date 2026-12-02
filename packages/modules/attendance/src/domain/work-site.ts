import { accept, refuse, type AttendanceResult } from './attendance-rejection.js';
import type { PunchLocation } from './time-event.js';

/**
 * Work sites and the clock-in area check (ADR-0084, owner decision 2 Dec 2026: block outside the
 * area).
 *
 * A **work site** is a place a company names and draws: a centre and a radius. It exists for one
 * purpose, the check below, and nothing else in the product reads it. It is not an organisational
 * unit and carries no time zone (the schedule still owns that, ADR-0055).
 *
 * A **site rule** says how one employment is checked: at one named site, or not at all (works
 * remotely). An employment with no rule may clock in at any of the company's active sites.
 *
 * The check applies to an employee's **own** punch only (`attendance.record-own-punch`, the Munaxa
 * Work app). A clock, an import or an administrator's entry is not checked:
 * those are already a decision by somebody accountable for it.
 */

export interface WorkSiteState {
  readonly id: string;
  readonly tenantId: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusMetres: number;
  readonly active: boolean;
  readonly version: number;
}

export type SiteRuleMode = 'site' | 'remote';

export const SITE_RULE_MODES: readonly SiteRuleMode[] = ['site', 'remote'];

export interface SiteRuleState {
  readonly id: string;
  readonly tenantId: string;
  readonly employmentId: string;
  readonly mode: SiteRuleMode;
  /** Present exactly when `mode` is `site`. */
  readonly siteId?: string;
  readonly version: number;
}

export const DEFAULT_RADIUS_METRES = 150;
export const MIN_RADIUS_METRES = 50;
export const MAX_RADIUS_METRES = 5000;
export const SITE_NAME_LIMIT = 120;

/**
 * How much of the phone's own accuracy estimate is allowed for, at most.
 *
 * Indoors a phone is often 20 to 40 metres out, so an honest person at the door of a 150 m site can
 * read as 170 m away. The estimate comes from the phone, so it is capped: a client claiming
 * "accurate to 5 km" does not widen the area by 5 km.
 */
export const MAX_ACCURACY_ALLOWANCE_METRES = 50;

const EARTH_RADIUS_METRES = 6_371_000;
const LATITUDE_LIMIT = 90;
const LONGITUDE_LIMIT = 180;

export interface WorkSiteInput {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusMetres?: number;
}

const onTheGlobe = (latitude: number, longitude: number): boolean =>
  Number.isFinite(latitude) &&
  Number.isFinite(longitude) &&
  Math.abs(latitude) <= LATITUDE_LIMIT &&
  Math.abs(longitude) <= LONGITUDE_LIMIT;

const radiusInRange = (radius: number): boolean =>
  Number.isInteger(radius) && radius >= MIN_RADIUS_METRES && radius <= MAX_RADIUS_METRES;

/** The checked values of a site, or the reason they are refused. */
export const checkedSite = (input: WorkSiteInput): AttendanceResult<Required<WorkSiteInput>> => {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const radiusMetres = input.radiusMetres ?? DEFAULT_RADIUS_METRES;

  if (name.length === 0 || name.length > SITE_NAME_LIMIT) return refuse('work_site_name_invalid');
  if (!onTheGlobe(input.latitude, input.longitude)) return refuse('work_site_place_invalid');
  if (!radiusInRange(radiusMetres)) {
    return refuse('work_site_radius_invalid', {
      min: String(MIN_RADIUS_METRES),
      max: String(MAX_RADIUS_METRES),
    });
  }
  return accept({ name, latitude: input.latitude, longitude: input.longitude, radiusMetres });
};

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Great-circle distance between two points, in metres (haversine). */
export const distanceMetres = (
  from: { readonly latitude: number; readonly longitude: number },
  to: { readonly latitude: number; readonly longitude: number },
): number => {
  const dLatitude = radians(to.latitude - from.latitude);
  const dLongitude = radians(to.longitude - from.longitude);
  const a =
    Math.sin(dLatitude / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(dLongitude / 2) ** 2;

  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(a)));
};

/** Whether a reading falls inside a site, allowing for a capped share of the phone's accuracy. */
export const insideSite = (site: WorkSiteState, location: PunchLocation): boolean => {
  const reported = location.accuracyMetres;
  const allowance =
    reported === undefined || !Number.isFinite(reported) || reported < 0
      ? 0
      : Math.min(reported, MAX_ACCURACY_ALLOWANCE_METRES);

  return distanceMetres(site, location) <= site.radiusMetres + allowance;
};

/** The sites one employment may clock in at. Empty means the check does not apply. */
export const sitesFor = (
  sites: readonly WorkSiteState[],
  rule: SiteRuleState | undefined,
): readonly WorkSiteState[] => {
  const active = sites.filter((site) => site.active);

  if (active.length === 0) return [];
  if (rule?.mode === 'remote') return [];
  if (rule?.mode === 'site') {
    const named = active.find((site) => site.id === rule.siteId);

    // A named site that was switched off or removed falls back to every active site, rather than
    // locking the person out of clocking in at all until somebody notices.
    if (named !== undefined) return [named];
  }
  return active;
};

/** What the check found: the site the punch was made at, or nothing when no site applies. */
export interface PunchPlace {
  readonly site?: WorkSiteState;
}

/**
 * The check itself. Accepted when no site applies to this employment (no `site`), or when the
 * reading is inside one of the sites that do (that `site`, the nearest when areas overlap). Refused
 * when a site applies and there is no reading, or it is outside.
 */
export const checkPunchPlace = (
  sites: readonly WorkSiteState[],
  rule: SiteRuleState | undefined,
  location: PunchLocation | undefined,
): AttendanceResult<PunchPlace> => {
  const allowed = sitesFor(sites, rule);

  if (allowed.length === 0) return accept({});
  if (location === undefined) return refuse('location_required');

  const inside = allowed
    .filter((site) => insideSite(site, location))
    .sort((a, b) => distanceMetres(a, location) - distanceMetres(b, location));

  return inside[0] === undefined ? refuse('outside_work_site') : accept({ site: inside[0] });
};
