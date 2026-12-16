export const VRANCEA_STRONGEST = 4;
const DISTANCE_STEP_KM = 10;

export type VranceaListedEvent = {
  date: string;
  magnitude: number;
  depth_km: number | null;
  distance_km: number;
};

export type VranceaSpan = {
  distanceKm: { min: number; max: number };
  depthKm: { min: number; max: number } | null;
};

const FIXED_CATALOGUE_DEPTHS_KM = new Set([5, 10]);

export function nearbyDepthKm(depthKm: number | null): number | null {
  return depthKm === null || FIXED_CATALOGUE_DEPTHS_KM.has(Math.round(depthKm)) ? null : depthKm;
}

export function roundedKm(km: number): number {
  return Math.round(km / DISTANCE_STEP_KM) * DISTANCE_STEP_KM;
}

export function listedVranceaEvents<T extends VranceaListedEvent>(
  events: readonly T[],
  latest: T,
  limit = VRANCEA_STRONGEST,
): T[] {
  const strongest = [...events]
    .sort((left, right) => right.magnitude - left.magnitude || left.date.localeCompare(right.date))
    .slice(0, limit);
  return strongest.some((event) => event.date === latest.date) ? strongest : [...strongest, latest];
}

export function isLatestVranceaEvent(
  event: VranceaListedEvent,
  latest: VranceaListedEvent,
  index: number,
): boolean {
  return index > 0 && event.date === latest.date;
}

function span(values: readonly number[]): { min: number; max: number } | null {
  if (values.length === 0) return null;
  return { min: roundedKm(Math.min(...values)), max: roundedKm(Math.max(...values)) };
}

export function vranceaSpan(events: readonly VranceaListedEvent[]): VranceaSpan | null {
  const distanceKm = span(events.map((event) => event.distance_km));
  if (distanceKm === null) return null;
  const depthKm = span(
    events.flatMap((event) => (event.depth_km === null ? [] : [event.depth_km])),
  );
  return { distanceKm, depthKm };
}

export function kmRange(range: { min: number; max: number }): string {
  return range.min === range.max ? String(range.min) : `${String(range.min)}–${String(range.max)}`;
}

const VRANCEA_CENTER = { longitude: 26.6, latitude: 45.7 };
const EARTH_RADIUS_KM = 6371;

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function vranceaBearingDegrees(longitude: number, latitude: number): number {
  const fromLatitude = radians(latitude);
  const toLatitude = radians(VRANCEA_CENTER.latitude);
  const deltaLongitude = radians(VRANCEA_CENTER.longitude - longitude);
  const y = Math.sin(deltaLongitude) * Math.cos(toLatitude);
  const x =
    Math.cos(fromLatitude) * Math.sin(toLatitude) -
    Math.sin(fromLatitude) * Math.cos(toLatitude) * Math.cos(deltaLongitude);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function pointTowardsVrancea(
  longitude: number,
  latitude: number,
  distanceKm: number,
): [number, number] {
  const bearing = radians(vranceaBearingDegrees(longitude, latitude));
  const angular = distanceKm / EARTH_RADIUS_KM;
  const fromLatitude = radians(latitude);
  const toLatitude = Math.asin(
    Math.sin(fromLatitude) * Math.cos(angular) +
      Math.cos(fromLatitude) * Math.sin(angular) * Math.cos(bearing),
  );
  const toLongitude =
    radians(longitude) +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angular) * Math.cos(fromLatitude),
      Math.cos(angular) - Math.sin(fromLatitude) * Math.sin(toLatitude),
    );
  return [(toLongitude * 180) / Math.PI, (toLatitude * 180) / Math.PI];
}
