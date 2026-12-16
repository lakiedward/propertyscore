import { z } from 'zod';

import { listedVranceaEvents } from '../../report/vrancea-display.ts';
import { distanceMeters } from '../accessibility/geo.ts';

export const EARTHQUAKE_QUERY = {
  radiusKm: 60,
  minMagnitude: 3.5,
  startYear: 1900,
} as const;

export const VRANCEA_QUERY = {
  minLatitude: 45.2,
  maxLatitude: 46.1,
  minLongitude: 25.9,
  maxLongitude: 27.2,
  minDepthKm: 60,
  minMagnitude: 5,
  startYear: 1900,
  centre: { longitude: 26.6, latitude: 45.7 },
  maxDistanceKm: 300,
} as const;

export const LISTED_NEARBY = 6;
const SAME_EVENT_SECONDS = 90;
const SAME_EVENT_KM = 100;
const EMSC_EARTHQUAKE_TYPES = new Set(['ke']);
const USGS_PLACE = /^\d+\s*km\s+[NSEW]{1,3}\s+of\s+(.+?),\s*[^,]+$/;
const LOST_LETTER = '?';
const CEDILLA_LETTERS: Record<string, string> = {
  '\u015e': '\u0218',
  '\u015f': '\u0219',
  '\u0162': '\u021a',
  '\u0163': '\u021b',
};

type CatalogueKey = 'usgs' | 'emsc';

export type CatalogueEvent = {
  catalogue: CatalogueKey;
  time: string;
  magnitude: number;
  magnitudeType: string | null;
  depthKm: number | null;
  longitude: number;
  latitude: number;
  place: string | null;
};

type EarthquakeSource = {
  key: CatalogueKey;
  name: string;
  license: string;
  url: string;
};

const EARTHQUAKE_SOURCES: Record<CatalogueKey, EarthquakeSource> = {
  usgs: {
    key: 'usgs',
    name: 'U.S. Geological Survey, catalogul ComCat',
    license: 'domeniu public',
    url: 'https://earthquake.usgs.gov/fdsnws/event/1/',
  },
  emsc: {
    key: 'emsc',
    name: 'EMSC (European-Mediterranean Seismological Centre)',
    license: 'CC BY 4.0',
    url: 'https://www.seismicportal.eu/fdsn-wsevent.html',
  },
};

export type EarthquakeReport = {
  catalogue: string;
  since_year: number;
  radius_km: number;
  min_magnitude: number;
  retrieved_on: string;
  sources: EarthquakeSource[];
  events: {
    date: string;
    magnitude: number;
    magnitude_type: string | null;
    depth_km: number | null;
    distance_km: number;
    place: string | null;
    location: [number, number];
    catalogue: CatalogueKey;
  }[];
};

export type VranceaEvent = {
  date: string;
  place: string | null;
  magnitude: number;
  magnitude_type: string | null;
  depth_km: number | null;
  distance_km: number;
  location: [number, number];
};

export type VranceaReport = {
  distance_km: number;
  since_year: number;
  min_magnitude: number;
  min_depth_km: number;
  count: number;
  retrieved_on: string;
  source: EarthquakeSource;
  strongest: VranceaEvent;
  latest: VranceaEvent;
  events: VranceaEvent[];
};

const usgsSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        mag: z.number().nullable(),
        magType: z.string().nullable().optional(),
        place: z.string().nullable(),
        time: z.number(),
        type: z.string(),
      }),
      geometry: z.object({ coordinates: z.array(z.number().nullable()).min(2) }),
    }),
  ),
});

const emscSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        mag: z.number().nullable(),
        magtype: z.string().nullable().optional(),
        depth: z.number().nullable().optional(),
        time: z.string(),
        lat: z.number(),
        lon: z.number(),
        evtype: z.string().nullable().optional(),
      }),
    }),
  ),
});

const geonamesSchema = z.object({
  geonames: z.object({
    features: z.array(
      z.object({
        properties: z.object({ name: z.string(), distance: z.number() }),
      }),
    ),
  }),
});

export function localityName(name: string): string {
  return name
    .trim()
    .replace(/[\u015e\u015f\u0162\u0163]/g, (letter) => CEDILLA_LETTERS[letter] ?? letter);
}

function usgsPlaceName(place: string | null): string | null {
  const name = place === null ? undefined : USGS_PLACE.exec(place.trim())?.[1];
  return name === undefined ? null : localityName(name);
}

export function knownPlace(place: string | null): string | null {
  return place === null || place.includes(LOST_LETTER) ? null : place;
}

export function usgsPlace(place: string | null): string | null {
  return knownPlace(usgsPlaceName(place));
}

export function needsLocality(event: CatalogueEvent): boolean {
  return knownPlace(event.place) === null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+^${}()|[\]\\]/g, '\\$&');
}

export function nearestLocality(body: unknown, hint: string | null): string | null {
  const names = geonamesSchema
    .parse(body)
    .geonames.features.toSorted(
      (left, right) => left.properties.distance - right.properties.distance,
    )
    .map((feature) => localityName(feature.properties.name))
    .filter((name) => name !== '' && !name.includes(LOST_LETTER));
  if (hint?.includes(LOST_LETTER)) {
    const pattern = new RegExp(`^${hint.split(LOST_LETTER).map(escapeRegExp).join('.')}$`, 'iu');
    const match = names.find((name) => pattern.test(name));
    if (match !== undefined) return match;
  }
  return names[0] ?? null;
}

function magnitudeType(value: string | null | undefined): string | null {
  const type = value?.trim().toLowerCase();
  return type === undefined || type === '' ? null : type;
}

export function parseUsgsEvents(body: unknown): CatalogueEvent[] {
  return usgsSchema.parse(body).features.flatMap((feature) => {
    const { mag, magType, place, time, type } = feature.properties;
    const [longitude, latitude, depth] = feature.geometry.coordinates;
    if (
      mag === null ||
      type !== 'earthquake' ||
      longitude === undefined ||
      longitude === null ||
      latitude === undefined ||
      latitude === null
    )
      return [];
    return [
      {
        catalogue: 'usgs' as const,
        time: new Date(time).toISOString(),
        magnitude: mag,
        magnitudeType: magnitudeType(magType),
        depthKm: depth ?? null,
        longitude,
        latitude,
        place: usgsPlaceName(place),
      },
    ];
  });
}

export function parseEmscEvents(body: unknown): CatalogueEvent[] {
  return emscSchema.parse(body).features.flatMap((feature) => {
    const { mag, magtype, depth, time, lat, lon, evtype } = feature.properties;
    if (mag === null || (evtype != null && !EMSC_EARTHQUAKE_TYPES.has(evtype))) return [];
    return [
      {
        catalogue: 'emsc' as const,
        time: new Date(time).toISOString(),
        magnitude: mag,
        magnitudeType: magnitudeType(magtype),
        depthKm: depth ?? null,
        longitude: lon,
        latitude: lat,
        place: null,
      },
    ];
  });
}

function kilometres(
  from: { longitude: number; latitude: number },
  to: { longitude: number; latitude: number },
): number {
  return (
    distanceMeters(
      { lng: from.longitude, lat: from.latitude },
      { lng: to.longitude, lat: to.latitude },
    ) / 1000
  );
}

function isSameEvent(left: CatalogueEvent, right: CatalogueEvent): boolean {
  const seconds = Math.abs(Date.parse(left.time) - Date.parse(right.time)) / 1000;
  return seconds <= SAME_EVENT_SECONDS && kilometres(left, right) <= SAME_EVENT_KM;
}

export function mergeCatalogues(
  primary: readonly CatalogueEvent[],
  secondary: readonly CatalogueEvent[],
): CatalogueEvent[] {
  const extra = secondary.filter((event) => !primary.some((kept) => isSameEvent(kept, event)));
  return [...primary, ...extra].sort((left, right) => left.time.localeCompare(right.time));
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function roundedDepth(event: CatalogueEvent): number | null {
  return event.depthKm === null ? null : Math.round(event.depthKm);
}

function location(event: CatalogueEvent): [number, number] {
  return [roundTo(event.longitude, 4), roundTo(event.latitude, 4)];
}

type NearbyInput = {
  longitude: number;
  latitude: number;
  usgs: readonly CatalogueEvent[];
  emsc: readonly CatalogueEvent[];
};

function nearbyEvents(input: NearbyInput): { event: CatalogueEvent; distanceKm: number }[] {
  return mergeCatalogues(input.usgs, input.emsc)
    .map((event) => ({ event, distanceKm: kilometres(input, event) }))
    .filter(
      ({ event, distanceKm }) =>
        distanceKm <= EARTHQUAKE_QUERY.radiusKm && event.magnitude >= EARTHQUAKE_QUERY.minMagnitude,
    );
}

export function listedNearby(input: NearbyInput): CatalogueEvent[] {
  return nearbyEvents(input)
    .map(({ event, distanceKm }) => ({
      event,
      magnitude: roundTo(event.magnitude, 1),
      distanceKm: Math.round(distanceKm),
    }))
    .toSorted(
      (left, right) => right.magnitude - left.magnitude || left.distanceKm - right.distanceKm,
    )
    .slice(0, LISTED_NEARBY)
    .map(({ event }) => event);
}

export function buildEarthquakeReport(
  input: NearbyInput & { retrievedOn: string },
): EarthquakeReport {
  const events = nearbyEvents(input).map(({ event, distanceKm }) => ({
    date: event.time.slice(0, 10),
    magnitude: roundTo(event.magnitude, 1),
    magnitude_type: event.magnitudeType,
    depth_km: roundedDepth(event),
    distance_km: Math.round(distanceKm),
    place: knownPlace(event.place),
    location: location(event),
    catalogue: event.catalogue,
  }));
  const used = new Set(events.map((event) => event.catalogue));
  const sources = (['usgs', 'emsc'] as const)
    .filter((key) => used.has(key))
    .map((key) => EARTHQUAKE_SOURCES[key]);
  return {
    catalogue:
      sources.length === 0
        ? 'catalogul USGS și EMSC'
        : `catalogul ${sources.map((source) => source.key.toUpperCase()).join(' și ')}`,
    since_year: EARTHQUAKE_QUERY.startYear,
    radius_km: EARTHQUAKE_QUERY.radiusKm,
    min_magnitude: EARTHQUAKE_QUERY.minMagnitude,
    retrieved_on: input.retrievedOn,
    sources,
    events,
  };
}

export function vranceaDistanceKm(address: { longitude: number; latitude: number }): number {
  return kilometres(address, VRANCEA_QUERY.centre);
}

function isVranceaEvent(event: CatalogueEvent): boolean {
  return (
    event.latitude >= VRANCEA_QUERY.minLatitude &&
    event.latitude <= VRANCEA_QUERY.maxLatitude &&
    event.longitude >= VRANCEA_QUERY.minLongitude &&
    event.longitude <= VRANCEA_QUERY.maxLongitude &&
    event.depthKm !== null &&
    event.depthKm >= VRANCEA_QUERY.minDepthKm &&
    event.magnitude >= VRANCEA_QUERY.minMagnitude &&
    Number(event.time.slice(0, 4)) >= VRANCEA_QUERY.startYear
  );
}

function strongerFirst(left: CatalogueEvent, right: CatalogueEvent): number {
  return right.magnitude - left.magnitude || left.time.localeCompare(right.time);
}

export function listedVrancea(events: readonly CatalogueEvent[]): CatalogueEvent[] {
  const qualifying = events
    .filter(isVranceaEvent)
    .toSorted((left, right) => left.time.localeCompare(right.time));
  const strongest = qualifying.toSorted(strongerFirst)[0];
  const latest = qualifying.at(-1);
  if (strongest === undefined || latest === undefined) return [];
  const shaped = (event: CatalogueEvent) => ({
    event,
    date: event.time.slice(0, 10),
    magnitude: roundTo(event.magnitude, 1),
    depth_km: roundedDepth(event),
    distance_km: 0,
  });
  const listed = listedVranceaEvents(qualifying.map(shaped), shaped(latest)).map(
    ({ event }) => event,
  );
  return listed.includes(strongest) ? listed : [...listed, strongest];
}

export function buildVranceaReport(input: {
  longitude: number;
  latitude: number;
  events: readonly CatalogueEvent[];
  retrievedOn: string;
}): VranceaReport | null {
  const events = input.events.filter(isVranceaEvent);
  const byStrength = [...events].sort(strongerFirst);
  const latest = [...events].sort((left, right) => right.time.localeCompare(left.time))[0];
  const strongest = byStrength[0];
  if (strongest === undefined || latest === undefined) return null;
  const toReport = (event: CatalogueEvent): VranceaEvent => ({
    date: event.time.slice(0, 10),
    place: knownPlace(event.place),
    magnitude: roundTo(event.magnitude, 1),
    magnitude_type: event.magnitudeType,
    depth_km: roundedDepth(event),
    distance_km: Math.round(kilometres(input, event)),
    location: location(event),
  });
  return {
    distance_km: Math.round(vranceaDistanceKm(input)),
    since_year: VRANCEA_QUERY.startYear,
    min_magnitude: VRANCEA_QUERY.minMagnitude,
    min_depth_km: VRANCEA_QUERY.minDepthKm,
    count: events.length,
    retrieved_on: input.retrievedOn,
    source: EARTHQUAKE_SOURCES.usgs,
    strongest: toReport(strongest),
    latest: toReport(latest),
    events: [...events].sort((left, right) => left.time.localeCompare(right.time)).map(toReport),
  };
}
