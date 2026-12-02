/**
 * The geometry of the clock-in areas map (ADR-0084): a site's circle as a polygon on the globe, and
 * the features the map draws. Kept apart from the map component so it can be tested without one.
 */

const EARTH_RADIUS_METRES = 6_371_000;
const CIRCLE_STEPS = 64;

export interface Circle {
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusMetres: number;
}

export interface SiteOnMap extends Circle {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
}

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const degrees = (value: number): number => (value * 180) / Math.PI;

/** A circle on the globe as a polygon, so the map draws it at its true size at every zoom. */
export const circlePolygon = (circle: Circle): [number, number][] => {
  const lat = radians(circle.latitude);
  const lng = radians(circle.longitude);
  const angular = circle.radiusMetres / EARTH_RADIUS_METRES;

  return Array.from({ length: CIRCLE_STEPS + 1 }, (_, step) => {
    const bearing = (2 * Math.PI * step) / CIRCLE_STEPS;
    const pointLat = Math.asin(
      Math.sin(lat) * Math.cos(angular) + Math.cos(lat) * Math.sin(angular) * Math.cos(bearing),
    );
    const pointLng =
      lng +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angular) * Math.cos(lat),
        Math.cos(angular) - Math.sin(lat) * Math.sin(pointLat),
      );
    return [degrees(pointLng), degrees(pointLat)];
  });
};

export interface AreaFeature {
  readonly type: 'Feature';
  readonly properties: { readonly kind: string };
  readonly geometry: { readonly type: 'Polygon'; readonly coordinates: [number, number][][] };
}

export interface AreaCollection {
  readonly type: 'FeatureCollection';
  readonly features: AreaFeature[];
}

const area = (circle: Circle, kind: string): AreaFeature => ({
  type: 'Feature' as const,
  properties: { kind },
  geometry: { type: 'Polygon' as const, coordinates: [circlePolygon(circle)] },
});

export const areas = (sites: readonly SiteOnMap[], draft: Circle | undefined): AreaCollection => ({
  type: 'FeatureCollection' as const,
  features: [
    ...sites.map((site) => area(site, site.active ? 'site' : 'off')),
    ...(draft === undefined ? [] : [area(draft, 'draft')]),
  ],
});

/** A MapLibre `match` expression on the feature's kind: the draft, a switched-off site, a site. */
export const byKind = (
  draft: number | string,
  other: number | string,
  site: number | string,
): unknown[] => ['match', ['get', 'kind'], 'draft', draft, 'off', other, site];
