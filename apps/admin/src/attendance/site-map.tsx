'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { Protocol as PmtilesProtocol } from 'pmtiles';
import 'maplibre-gl/dist/maplibre-gl.css';

import { areas, byKind, type Circle } from './site-map-geometry';

/**
 * Drawing a work site's area on Munaxa's own map (ADR-0084): click the map to put the centre, set
 * the radius, and the circle shows what the clock-in check will accept.
 *
 * The map is Munaxa's own (munaxa-platform infra/maps): one OpenStreetMap file in the PMTiles format
 * with its styles, fonts and icons on maps.munaxa.com. Nothing is fetched from an outside map
 * service, and nothing here reads the administrator's own location (the admin's Permissions-Policy
 * turns geolocation off). security-headers.mjs allows the same host in connect-src.
 *
 * The centre and radius are ordinary form fields (`latitude`, `longitude`, `radiusMetres`), so the
 * form still works, by typing the numbers, when the map cannot load.
 */

const MAP_BASE_URL = 'https://maps.munaxa.com';

/** MapLibre's worker, served by this site (scripts/copy-map-worker.mjs puts it in public/). */
const WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';

/** Amman, when there is nothing on the map yet. */
const DEFAULT_CENTRE = { latitude: 31.95, longitude: 35.91 };

const MIN_RADIUS = 50;
const MAX_RADIUS = 5000;
const SLIDER_MAX = 1000;
const DEFAULT_RADIUS = 150;
const DRAFT_COLOUR = '#7a1f45';
const SITE_COLOUR = '#3b82f6';
const OFF_COLOUR = '#9ca3af';

export type { SiteOnMap } from './site-map-geometry';
import type { SiteOnMap } from './site-map-geometry';

export interface SiteMapLabels {
  readonly map: string;
  readonly unavailable: string;
  readonly hint: string;
  readonly latitude: string;
  readonly longitude: string;
  readonly radius: string;
  readonly metres: string;
}

export const mapStyleUrl = (dark: boolean, language: string): string =>
  `${MAP_BASE_URL}/styles/${dark ? 'dark' : 'light'}-${language === 'ar' ? 'ar' : 'en'}.json`;

const isDark = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

const finite = (value: string): number | undefined => {
  const parsed = Number(value);
  return value.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined;
};

/** The PMTiles reader, registered once per page (the map may be made more than once). */
let pmtiles: PmtilesProtocol | undefined;

interface Latest {
  readonly others: readonly SiteOnMap[];
  readonly draft: Circle | undefined;
}

const addAreaLayers = (map: MapLibreMap, latest: Latest): void => {
  if (map.getSource('areas') !== undefined) return;
  map.addSource('areas', { type: 'geojson', data: areas(latest.others, latest.draft) });
  map.addLayer({
    id: 'areas-fill',
    type: 'fill',
    source: 'areas',
    paint: {
      'fill-color': byKind(DRAFT_COLOUR, OFF_COLOUR, SITE_COLOUR) as never,
      'fill-opacity': byKind(0.25, 0.12, 0.12) as never,
    },
  });
  map.addLayer({
    id: 'areas-line',
    type: 'line',
    source: 'areas',
    paint: {
      'line-color': byKind(DRAFT_COLOUR, OFF_COLOUR, SITE_COLOUR) as never,
      'line-width': byKind(3, 1.5, 1.5) as never,
    },
  });
};

interface MapHooks {
  readonly isCancelled: () => boolean;
  readonly onReady: () => void;
  readonly onFailed: () => void;
  readonly onPick: (latitude: number, longitude: number) => void;
}

/** Loads MapLibre and the PMTiles reader, and makes the map with the circles layer. */
const createSiteMap = async (
  element: HTMLDivElement,
  language: string,
  latest: RefObject<Latest>,
  hooks: MapHooks,
): Promise<MapLibreMap | undefined> => {
  const [maplibregl, { Protocol }] = await Promise.all([import('maplibre-gl'), import('pmtiles')]);
  maplibregl.setWorkerUrl(WORKER_URL);
  if (pmtiles === undefined) {
    pmtiles = new Protocol();
    maplibregl.addProtocol('pmtiles', pmtiles.tile);
  }
  if (hooks.isCancelled()) return undefined;

  const start = latest.current.draft ?? latest.current.others[0] ?? DEFAULT_CENTRE;
  const map = new maplibregl.Map({
    container: element,
    style: mapStyleUrl(isDark(), language),
    center: [start.longitude, start.latitude],
    zoom: start === DEFAULT_CENTRE ? 11 : 15,
    attributionControl: { compact: true },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.getCanvas().style.cursor = 'crosshair';
  map.on('style.load', () => addAreaLayers(map, latest.current));
  map.on('load', () => {
    addAreaLayers(map, latest.current);
    hooks.onReady();
  });
  map.on('error', (event) => {
    if (!map.isStyleLoaded() && event.error.message !== '') hooks.onFailed();
  });
  map.on('click', (event) => hooks.onPick(event.lngLat.lat, event.lngLat.lng));
  return map;
};

/** Makes the map once, keeps the circles in it, and reports clicks as a new centre. */
const useSiteMap = (
  container: RefObject<HTMLDivElement | null>,
  language: string,
  latest: RefObject<Latest>,
  onPick: (latitude: number, longitude: number) => void,
): {
  readonly map: RefObject<MapLibreMap | null>;
  readonly ready: boolean;
  readonly failed: boolean;
} => {
  const map = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    let cancelled = false;
    let observer: MutationObserver | null = null;
    const element = container.current;
    if (element === null) return undefined;

    createSiteMap(element, language, latest, {
      isCancelled: () => cancelled,
      onReady: () => {
        if (!cancelled) setReady(true);
      },
      onFailed: () => {
        if (!cancelled) setFailed(true);
      },
      onPick: (lat, lng) => pick.current(lat, lng),
    })
      .then((created) => {
        if (created === undefined) return;
        if (cancelled) {
          created.remove();
          return;
        }
        map.current = created;
        // Follow the page's light/dark switch.
        let dark = isDark();
        observer = new MutationObserver(() => {
          if (isDark() === dark) return;
          dark = isDark();
          created.setStyle(mapStyleUrl(dark, language), { diff: false });
        });
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class'],
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      observer?.disconnect();
      map.current?.remove();
      map.current = null;
    };
  }, [container, language, latest]);

  return { map, ready, failed };
};

const FIELD = 'h-10 rounded-md border border-input bg-background px-3 text-sm';

const CoordinateField = ({
  name,
  label,
  value,
  onChange,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactNode => (
  <label className="flex flex-col gap-1 text-sm font-medium">
    {label}
    <input
      name={name}
      required
      dir="ltr"
      inputMode="decimal"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={FIELD}
    />
  </label>
);

const RadiusFields = ({
  labels,
  radius,
  metres,
  onChange,
}: {
  readonly labels: SiteMapLabels;
  readonly radius: string;
  readonly metres: number;
  readonly onChange: (value: string) => void;
}): ReactNode => (
  <>
    <label className="flex flex-col gap-1 text-sm font-medium">
      {labels.radius}
      <span className="flex items-center gap-2">
        <input
          name="radiusMetres"
          type="number"
          required
          min={MIN_RADIUS}
          max={MAX_RADIUS}
          step={10}
          dir="ltr"
          value={radius}
          onChange={(event) => onChange(event.target.value)}
          className={`${FIELD} w-28`}
        />
        <span className="text-muted-foreground">{labels.metres}</span>
      </span>
    </label>
    <input
      type="range"
      aria-label={labels.radius}
      min={MIN_RADIUS}
      max={SLIDER_MAX}
      step={10}
      value={Math.min(metres, SLIDER_MAX)}
      onChange={(event) => onChange(event.target.value)}
      className="w-full accent-primary sm:col-span-3"
    />
  </>
);

const draftOf = (latitude: string, longitude: string, metres: number): Circle | undefined => {
  const lat = finite(latitude);
  const lng = finite(longitude);
  return lat === undefined || lng === undefined
    ? undefined
    : { latitude: lat, longitude: lng, radiusMetres: metres };
};

/**
 * The area picker. `others` are the company's other sites, drawn for reference; `initial` is the
 * site being changed, or nothing for a new one.
 */
export const SiteAreaPicker = ({
  initial,
  others,
  language,
  labels,
}: {
  readonly initial?: Circle;
  readonly others: readonly SiteOnMap[];
  readonly language: string;
  readonly labels: SiteMapLabels;
}): ReactNode => {
  const container = useRef<HTMLDivElement>(null);
  const [latitude, setLatitude] = useState(initial === undefined ? '' : String(initial.latitude));
  const [longitude, setLongitude] = useState(
    initial === undefined ? '' : String(initial.longitude),
  );
  const [radius, setRadius] = useState(String(initial?.radiusMetres ?? DEFAULT_RADIUS));
  const metres = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, finite(radius) ?? DEFAULT_RADIUS));
  const draft = draftOf(latitude, longitude, metres);
  const latest = useRef<Latest>({ others, draft });
  latest.current = { others, draft };

  const { map, ready, failed } = useSiteMap(container, language, latest, (lat, lng) => {
    setLatitude(lat.toFixed(6));
    setLongitude(lng.toFixed(6));
  });

  useEffect(() => {
    if (map.current === null || !ready) return;
    void map.current.getSource<GeoJSONSource>('areas')?.setData(areas(others, draft));
  }, [map, ready, others, draft]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{labels.hint}</p>
      <div className="relative h-[360px] overflow-hidden rounded-xl border bg-muted md:h-[440px]">
        {/* Sized by its parent, never `absolute inset-0`: MapLibre adds .maplibregl-map
           (position: relative) to this element, and its stylesheet loads after the app's, so
           `absolute` lost and the map was 0 px tall (blank map in Testing, 3 Dec 2026). */}
        <div ref={container} className="h-full w-full" role="region" aria-label={labels.map} />
        {failed ? (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">
            {labels.unavailable}
          </div>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <CoordinateField
          name="latitude"
          label={labels.latitude}
          value={latitude}
          onChange={setLatitude}
        />
        <CoordinateField
          name="longitude"
          label={labels.longitude}
          value={longitude}
          onChange={setLongitude}
        />
        <RadiusFields labels={labels} radius={radius} metres={metres} onChange={setRadius} />
      </div>
    </div>
  );
};
