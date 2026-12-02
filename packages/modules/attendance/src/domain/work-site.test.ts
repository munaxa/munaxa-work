import { describe, expect, it } from 'vitest';

import {
  checkedSite,
  checkPunchPlace,
  distanceMetres,
  MAX_ACCURACY_ALLOWANCE_METRES,
  sitesFor,
  type SiteRuleState,
  type WorkSiteState,
} from './work-site.js';

/** Metres per degree of latitude, near enough for building test points. */
const METRES_PER_DEGREE = 111_195;

const office: WorkSiteState = {
  id: 'site-office',
  tenantId: 't',
  name: 'Head office',
  latitude: 31.9539,
  longitude: 35.9106,
  radiusMetres: 150,
  active: true,
  version: 1,
};

const warehouse: WorkSiteState = {
  ...office,
  id: 'site-warehouse',
  name: 'Warehouse',
  latitude: 32.05,
  longitude: 35.85,
};

/** A point `metres` due north of a site. */
const northOf = (site: WorkSiteState, metres: number, accuracyMetres?: number) => ({
  latitude: site.latitude + metres / METRES_PER_DEGREE,
  longitude: site.longitude,
  ...(accuracyMetres === undefined ? {} : { accuracyMetres }),
});

const rule = (mode: 'site' | 'remote', siteId?: string): SiteRuleState => ({
  id: 'rule',
  tenantId: 't',
  employmentId: 'e',
  mode,
  ...(siteId === undefined ? {} : { siteId }),
  version: 1,
});

describe('Work sites and the clock-in area check (ADR-0084)', () => {
  it('measures distance on the globe', () => {
    expect(distanceMetres(office, northOf(office, 1000))).toBeCloseTo(1000, -1);
    expect(distanceMetres(office, office)).toBe(0);
  });

  it('checks nobody while the company has no active site', () => {
    expect(checkPunchPlace([], undefined, undefined)).toMatchObject({ ok: true });
    expect(checkPunchPlace([{ ...office, active: false }], undefined, undefined)).toMatchObject({
      ok: true,
    });
  });

  it('refuses a punch with no location once a site applies', () => {
    expect(checkPunchPlace([office], undefined, undefined)).toMatchObject({
      ok: false,
      error: { messageKey: 'attendance.rejection.location_required' },
    });
  });

  it('accepts inside the radius and refuses outside it', () => {
    expect(checkPunchPlace([office], undefined, northOf(office, 140)).ok).toBe(true);
    expect(checkPunchPlace([office], undefined, northOf(office, 400))).toMatchObject({
      ok: false,
      error: { messageKey: 'attendance.rejection.outside_work_site' },
    });
  });

  it('allows for the phone’s accuracy, but never more than the cap', () => {
    // 180 m out with 40 m accuracy: inside 150 + 40.
    expect(checkPunchPlace([office], undefined, northOf(office, 180, 40)).ok).toBe(true);
    // A phone claiming 5 km accuracy gets the capped allowance only.
    const far = 150 + MAX_ACCURACY_ALLOWANCE_METRES + 30;
    expect(checkPunchPlace([office], undefined, northOf(office, far, 5000)).ok).toBe(false);
  });

  it('an employment with no rule may use any active site', () => {
    expect(checkPunchPlace([office, warehouse], undefined, northOf(warehouse, 20))).toMatchObject({
      ok: true,
      value: { site: { id: warehouse.id } },
    });
  });

  it('names no site when the check does not apply', () => {
    expect(checkPunchPlace([], undefined, northOf(office, 20))).toEqual({ ok: true, value: {} });
  });

  it('an employment held to one site may not clock in at another', () => {
    const held = rule('site', office.id);

    expect(checkPunchPlace([office, warehouse], held, northOf(office, 20)).ok).toBe(true);
    expect(checkPunchPlace([office, warehouse], held, northOf(warehouse, 20)).ok).toBe(false);
  });

  it('a remote employment is not checked, even with no location', () => {
    expect(checkPunchPlace([office], rule('remote'), undefined).ok).toBe(true);
  });

  it('a person held to a site that was switched off falls back to the active sites', () => {
    const held = rule('site', office.id);
    const sites = [{ ...office, active: false }, warehouse];

    expect(sitesFor(sites, held).map((site) => site.id)).toEqual([warehouse.id]);
  });

  it('refuses a site with no name, off the globe, or with a radius out of range', () => {
    const good = { name: ' Office ', latitude: 31.9, longitude: 35.9 };

    expect(checkedSite(good)).toMatchObject({
      ok: true,
      value: { name: 'Office', radiusMetres: 150 },
    });
    expect(checkedSite({ ...good, name: '  ' }).ok).toBe(false);
    expect(checkedSite({ ...good, latitude: 91 }).ok).toBe(false);
    expect(checkedSite({ ...good, longitude: Number.NaN }).ok).toBe(false);
    expect(checkedSite({ ...good, radiusMetres: 10 }).ok).toBe(false);
    expect(checkedSite({ ...good, radiusMetres: 10_000 }).ok).toBe(false);
    expect(checkedSite({ ...good, radiusMetres: 150.5 }).ok).toBe(false);
  });
});
