import { execFile } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { z } from 'zod';

import { WorkerError } from '../../lib/errors.ts';
import { readCsvRecords } from './csv.ts';
import type { StopService } from './accessibility.formula.ts';
import type { AccessibilityParams } from './accessibility.params.ts';
import { clockSeconds, nonEmpty } from './gtfs.ts';
import type { LngLat } from './transit.types.ts';

const run = promisify(execFile);

const R5_MEMORY_SHARE = 0.6;
const MEBIBYTE = 1024 ** 2;

export const ROUTE_SCRIPT = fileURLToPath(new URL('../../../transit/route.py', import.meta.url));

type RoutingPoint = LngLat & { id: string; linkMaxM?: number; radiusM?: number };

export type WalkLinkSettings = { snap_max_m: number; private_max_m: number };

export type OriginFallbackSettings = NonNullable<AccessibilityParams['origin_fallback']>;

export type RoutingJob = {
  osmPbf: string;
  gtfs: string[];
  date: string;
  windowStart: string;
  windowMinutes: number;
  detailDeparture: string;
  walkSpeedKmh: number;
  maxMinutes: number;
  maxRides: number;
  stopWalkMaxMinutes: number;
  origins: RoutingPoint[];
  stops: RoutingPoint[];
  destinations: RoutingPoint[];
  withMatrix: boolean;
  withItineraries: boolean;
  workDir: string;
  walkLink?: WalkLinkSettings;
  /** GeoJSON FeatureCollection of the snapshot's residential areas; longer alley links must stay inside. */
  residentialAreas?: string;
  originFallback?: OriginFallbackSettings;
};

export type RoutingSettings = Pick<
  RoutingJob,
  | 'windowStart'
  | 'windowMinutes'
  | 'detailDeparture'
  | 'walkSpeedKmh'
  | 'maxMinutes'
  | 'maxRides'
  | 'stopWalkMaxMinutes'
>;

export function routingSettings(params: AccessibilityParams): RoutingSettings {
  const { reference } = params;
  const maxRadius = Math.max(...Object.values(params.modes).map((mode) => mode.radius_m));
  return {
    windowStart: reference.window_start,
    windowMinutes: (clockSeconds(reference.window_end) - clockSeconds(reference.window_start)) / 60,
    detailDeparture: reference.detail_departure,
    walkSpeedKmh: params.walk_speed_kmh,
    maxMinutes: params.travel.max_minutes,
    maxRides: params.travel.max_transfers + 1,
    stopWalkMaxMinutes: Math.ceil(maxRadius / ((params.walk_speed_kmh * 1000) / 60)) + 1,
  };
}

export function walkLinkSettings(params: AccessibilityParams): WalkLinkSettings | undefined {
  const link = params.walk_link;
  return link ? { snap_max_m: link.snap_max_m, private_max_m: link.private_max_m } : undefined;
}

export function originLinkMaxM(
  params: AccessibilityParams,
  isResidential: boolean,
): number | undefined {
  return params.walk_link && isResidential ? params.walk_link.private_max_m_residential : undefined;
}

export function servedStopRadii(
  services: readonly StopService[],
  params: Pick<AccessibilityParams, 'modes'>,
): Map<string, number> {
  const radii = new Map<string, number>();
  for (const service of services) {
    const mode = params.modes[service.mode];
    const departures = service.departuresPerHour ?? mode.osm_departures_per_hour;
    if (departures <= 0) continue;
    radii.set(service.stopKey, Math.max(radii.get(service.stopKey) ?? 0, mode.radius_m));
  }
  return radii;
}

export type DestinationTiming = {
  transitMinutes: number | null;
  walkMinutes: number | null;
};

type TripLeg = {
  mode: 'walk' | 'transit';
  routeId: string | null;
  coordinates: [number, number][];
};

export type Itinerary = {
  walkMinutes: number;
  waitMinutes: number;
  rideMinutes: number;
  transfers: number;
  routeId: string | null;
  legs?: TripLeg[];
  walkLegs?: TripLeg[];
};

export type RoutingResult = {
  walkToStops: Map<string, { stopId: string; minutes: number }[]>;
  destinations: Map<string, Map<string, DestinationTiming>>;
  itineraries: Map<string, Map<string, Itinerary>>;
  matrixPath: string | null;
  gtfsArchives: string[];
};

export type RoutingRunner = (command: string, args: readonly string[]) => Promise<void>;

async function defaultRunner(command: string, args: readonly string[]): Promise<void> {
  await run(command, [...args], { maxBuffer: 64 * 1024 * 1024 });
}

const EXTRA_COLUMNS = [
  ['link_max_m', 'linkMaxM'],
  ['radius_m', 'radiusM'],
] as const;

function pointsCsv(points: readonly RoutingPoint[]): string {
  const extras = EXTRA_COLUMNS.filter(([, field]) =>
    points.some((point) => point[field] !== undefined),
  );
  const header = ['id', 'lng', 'lat', ...extras.map(([column]) => column)].join(',');
  const rows = points.map((point) =>
    [
      point.id,
      point.lng,
      point.lat,
      ...extras.map(([, field]) => (point[field] === undefined ? '' : String(point[field]))),
    ].join(','),
  );
  return `${header}\n${rows.join('\n')}\n`;
}

function optionalNumber(value: string | undefined): number | null {
  if (value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function nested<T>(map: Map<string, Map<string, T>>, outer: string): Map<string, T> {
  const existing = map.get(outer);
  if (existing) return existing;
  const created = new Map<string, T>();
  map.set(outer, created);
  return created;
}

const coordinatesSchema = z.array(z.tuple([z.number(), z.number()]));

function parseCoordinates(value: string | undefined): [number, number][] {
  try {
    const parsed = coordinatesSchema.safeParse(JSON.parse(value ?? ''));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

async function* readOptionalCsvRecords(path: string): AsyncGenerator<Record<string, string>> {
  const isPresent = await access(path).then(
    () => true,
    () => false,
  );
  if (isPresent) yield* readCsvRecords(path);
}

function routedGtfsArchives(gtfs: readonly string[], outputDir: string): string[] {
  return gtfs.map((_, index) => join(outputDir, `gtfs-${index}.zip`));
}

async function readRoutingOutputs(
  outputDir: string,
  withMatrix: boolean,
  gtfsArchives: string[],
): Promise<RoutingResult> {
  const walkToStops = new Map<string, { stopId: string; minutes: number }[]>();
  for await (const row of readCsvRecords(join(outputDir, 'walk_stops.csv'))) {
    const minutes = optionalNumber(row.minutes);
    if (!row.origin_id || !row.stop_id || minutes === null) continue;
    const list = walkToStops.get(row.origin_id) ?? [];
    list.push({ stopId: row.stop_id, minutes });
    walkToStops.set(row.origin_id, list);
  }
  const destinations = new Map<string, Map<string, DestinationTiming>>();
  for await (const row of readCsvRecords(join(outputDir, 'destinations.csv'))) {
    if (!row.origin_id || !row.destination_id) continue;
    nested(destinations, row.origin_id).set(row.destination_id, {
      transitMinutes: optionalNumber(row.transit_minutes),
      walkMinutes: optionalNumber(row.walk_minutes),
    });
  }
  const itineraries = new Map<string, Map<string, Itinerary>>();
  for await (const row of readCsvRecords(join(outputDir, 'itineraries.csv'))) {
    if (!row.origin_id || !row.destination_id) continue;
    nested(itineraries, row.origin_id).set(row.destination_id, {
      walkMinutes: optionalNumber(row.walk_minutes) ?? 0,
      waitMinutes: optionalNumber(row.wait_minutes) ?? 0,
      rideMinutes: optionalNumber(row.ride_minutes) ?? 0,
      transfers: optionalNumber(row.transfers) ?? 0,
      routeId: nonEmpty(row.route_id),
    });
  }
  for await (const row of readOptionalCsvRecords(join(outputDir, 'itinerary_legs.csv'))) {
    const itinerary = itineraries.get(row.origin_id ?? '')?.get(row.destination_id ?? '');
    const coordinates = parseCoordinates(row.coordinates);
    if (!itinerary || coordinates.length < 2) continue;
    const leg: TripLeg = {
      mode: row.mode === 'walk' ? 'walk' : 'transit',
      routeId: nonEmpty(row.route_id),
      coordinates,
    };
    if (row.trip === 'walk') itinerary.walkLegs = [...(itinerary.walkLegs ?? []), leg];
    else itinerary.legs = [...(itinerary.legs ?? []), leg];
  }
  return {
    walkToStops,
    destinations,
    itineraries,
    matrixPath: withMatrix ? join(outputDir, 'matrix.bin') : null,
    gtfsArchives,
  };
}

export function containerMemoryBytes(): number {
  const total = totalmem();
  const constrained = process.constrainedMemory();
  return constrained > 0 ? Math.min(constrained, total) : total;
}

export function r5MaxMemory(limitBytes: number): string {
  return `${String(Math.floor((limitBytes * R5_MEMORY_SHARE) / MEBIBYTE))}M`;
}

export async function runTransitRouting(
  job: RoutingJob,
  runner: RoutingRunner = defaultRunner,
): Promise<RoutingResult> {
  const outputDir = join(job.workDir, 'routing');
  await mkdir(outputDir, { recursive: true });
  const files = {
    origins: join(job.workDir, 'origins.csv'),
    stops: join(job.workDir, 'stops.csv'),
    destinations: join(job.workDir, 'destinations.csv'),
  };
  await writeFile(files.origins, pointsCsv(job.origins), 'utf8');
  await writeFile(files.stops, pointsCsv(job.stops), 'utf8');
  await writeFile(files.destinations, pointsCsv(job.destinations), 'utf8');
  let walkLink: (WalkLinkSettings & { residential_areas?: string }) | undefined = job.walkLink;
  if (walkLink && job.residentialAreas !== undefined) {
    const areasPath = join(job.workDir, 'residential_areas.geojson');
    await writeFile(areasPath, job.residentialAreas, 'utf8');
    walkLink = { ...walkLink, residential_areas: areasPath };
  }
  const jobPath = join(job.workDir, 'job.json');
  await writeFile(
    jobPath,
    JSON.stringify({
      osm_pbf: job.osmPbf,
      gtfs: job.gtfs,
      date: job.date,
      window_start: job.windowStart,
      window_minutes: job.windowMinutes,
      detail_departure: job.detailDeparture,
      walk_speed_kmh: job.walkSpeedKmh,
      max_minutes: job.maxMinutes,
      max_rides: job.maxRides,
      stop_walk_max_minutes: job.stopWalkMaxMinutes,
      transport_modes: ['TRAM', 'SUBWAY', 'BUS'],
      origins: files.origins,
      stops: files.stops,
      destinations: files.destinations,
      matrix: job.withMatrix,
      itineraries: job.withItineraries,
      output_dir: outputDir,
      ...(walkLink ? { walk_link: walkLink } : {}),
      ...(job.originFallback ? { origin_fallback: job.originFallback } : {}),
      r5py_arguments: ['--max-memory', r5MaxMemory(containerMemoryBytes())],
    }),
    'utf8',
  );
  try {
    await runner('python3', [ROUTE_SCRIPT, jobPath]);
  } catch (error) {
    throw new WorkerError('transit_routing_failed', 'The r5py routing job failed', {
      cause: error,
    });
  }
  return readRoutingOutputs(outputDir, job.withMatrix, routedGtfsArchives(job.gtfs, outputDir));
}

export async function readMatrixRows(path: string, size: number): Promise<Buffer[]> {
  const data = await readFile(path);
  if (data.length !== size * size * 2) {
    throw new WorkerError('transit_matrix_invalid', 'The travel matrix has the wrong size');
  }
  return Array.from({ length: size }, (_, row) =>
    data.subarray(row * size * 2, (row + 1) * size * 2),
  );
}
