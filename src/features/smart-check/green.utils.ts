import type { LngLat, LngLatBounds } from '@/components/map/map.config';
import type { MapFeatureCollection } from '@/components/map/map-canvas';
import { areaCollection } from './report-map.utils';
import type { ReportResult } from './report.types';

type Green = NonNullable<ReportResult['sections']['green']>;
export type GreenPark = Green['parks'][number];

const LISTED_PARKS = 9;
const LARGE_PARK_HA = 1;
const NEARBY_PARK_M = 300;
const WALK_METRES_PER_MINUTE = 80;
const FRAME_PADDING_DEGREES = 0.0015;
const PARK_FOCUS_MARGIN = 0.4;
const PARK_FOCUS_MIN_DEGREES = 0.0004;

export const GREEN_AMENITIES = ['playground', 'dog_park', 'sports'] as const;

function walkDuration(park: Pick<GreenPark, 'walk_m' | 'walk_seconds'>): number {
  return park.walk_seconds === undefined
    ? park.walk_m / WALK_METRES_PER_MINUTE
    : park.walk_seconds / 60;
}

export function parkWalkMinutes(park: Pick<GreenPark, 'walk_m' | 'walk_seconds'>): number {
  return Math.max(1, Math.round(walkDuration(park)));
}

export function isParkWalkEstimated(park: GreenPark, section: Green | null): boolean {
  if (park.walk_seconds !== undefined || !section) return false;
  return (
    section.distance_method === 'straight_line' ||
    section.parks.some((candidate) => candidate.walk_seconds !== undefined)
  );
}

function byWalkDuration(section: Green): GreenPark[] {
  return [...section.parks].sort((left, right) => walkDuration(left) - walkDuration(right));
}

/** Until formula v3 only parks of at least 0.5 ha counted as nearby parks. */
const V3_SMALL_PARK_MIN_HA = 0.5;

/** Whether the report was scored with a formula (v4 on) that counts parks under 0.5 ha. */
export function countsSmallParks(section: Green | null | undefined): boolean {
  const minHa = section?.thresholds?.small_min_ha;
  return minHa !== undefined && minHa < V3_SMALL_PARK_MIN_HA;
}

function nearbyLimit(section: Green): number {
  return section.thresholds?.small_full_m ?? NEARBY_PARK_M;
}

export function nearbyPark(section: Green | null | undefined): GreenPark | undefined {
  if (!section) return undefined;
  return byWalkDuration(section).find((park) => isNearbyPark(section, park));
}

export function listedParks(section: Green): GreenPark[] {
  const sorted = byWalkDuration(section);
  const shown = sorted.filter(
    (park) => park.area_ha >= LARGE_PARK_HA || isNearbyPark(section, park),
  );
  return (shown.length > 0 ? shown : sorted).slice(0, LISTED_PARKS);
}

export function parksSummary(parks: readonly GreenPark[]) {
  const farthest = parks.reduce<GreenPark | undefined>(
    (far, park) => (!far || walkDuration(park) > walkDuration(far) ? park : far),
    undefined,
  );
  const biggest = parks.reduce<GreenPark | undefined>(
    (big, park) => (!big || park.area_ha > big.area_ha ? park : big),
    undefined,
  );
  return {
    farthest,
    biggest,
    totalHa: parks.reduce((sum, park) => sum + park.area_ha, 0),
  };
}

export function areasOf(section: Green, parkIds: readonly string[]): MapFeatureCollection {
  const wanted = new Set(parkIds);
  return areaCollection(
    section.areas.features
      .filter((feature) => {
        const id = feature.properties?.id;
        return typeof id === 'string' && wanted.has(id);
      })
      .map((feature) => feature.geometry),
  );
}

function polygonPoints(areas: MapFeatureCollection | undefined) {
  return (
    areas?.features.flatMap(({ geometry }) => {
      if (geometry.type === 'Polygon') return geometry.coordinates.flat();
      if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat(2);
      return [];
    }) ?? []
  );
}

function extentOf(points: readonly (readonly number[])[]): LngLatBounds {
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  for (const [longitude = NaN, latitude = NaN] of points) {
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  return [
    [west, south],
    [east, north],
  ];
}

function expand([[west, south], [east, north]]: LngLatBounds, x: number, y: number): LngLatBounds {
  return [
    [west - x, south - y],
    [east + x, north + y],
  ];
}

export function framingBounds(
  points: readonly LngLat[],
  areas?: MapFeatureCollection,
): LngLatBounds {
  return expand(
    extentOf([...points, ...polygonPoints(areas)]),
    FRAME_PADDING_DEGREES,
    FRAME_PADDING_DEGREES,
  );
}

export function isNearbyPark(section: Green, park: Pick<GreenPark, 'walk_m'>): boolean {
  return park.walk_m <= nearbyLimit(section);
}

export function parkExtent(section: Green, park: GreenPark): LngLatBounds {
  const outline = polygonPoints(areasOf(section, [park.id]));
  return extentOf(outline.length > 0 ? outline : [park.center]);
}

export function parkFocusBounds(extent: LngLatBounds): LngLatBounds {
  const [[west, south], [east, north]] = extent;
  return expand(
    extent,
    Math.max((east - west) * PARK_FOCUS_MARGIN, PARK_FOCUS_MIN_DEGREES),
    Math.max((north - south) * PARK_FOCUS_MARGIN, PARK_FOCUS_MIN_DEGREES),
  );
}

export type BadgeSide = 'east' | 'west';

export function parkBadgePlacement(
  extent: LngLatBounds,
  address: LngLat,
): { position: LngLat; side: BadgeSide } {
  const [[west, south], [east, north]] = extent;
  const latitude = (south + north) / 2;
  return (west + east) / 2 >= address[0]
    ? { position: [east, latitude], side: 'east' }
    : { position: [west, latitude], side: 'west' };
}
