import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import type { AccessibilityParams } from './accessibility.params.ts';
import {
  containerMemoryBytes,
  originLinkMaxM,
  r5MaxMemory,
  readMatrixRows,
  ROUTE_SCRIPT,
  runTransitRouting,
  servedStopRadii,
  walkLinkSettings,
  type RoutingJob,
} from './routing.ts';
import { TEST_PARAMS } from './test-params.ts';

const AREAS = '{"type":"FeatureCollection","features":[]}';

const V5_PARAMS: AccessibilityParams = {
  ...TEST_PARAMS,
  walk_link: { snap_max_m: 150, private_max_m: 150, private_max_m_residential: 250 },
  origin_fallback: { stop_within_m: 200, streets: 3, max_m: 150, detour_factor: 1.3 },
};

const directories: string[] = [];

afterAll(async () => {
  await Promise.all(directories.map((path) => rm(path, { recursive: true, force: true })));
});

async function job(): Promise<RoutingJob> {
  const workDir = await mkdtemp(join(tmpdir(), 'routing-'));
  directories.push(workDir);
  const archive = join(workDir, 'tursib.zip');
  const folder = join(workDir, 'osm-gtfs');
  await writeFile(archive, 'zip');
  await mkdir(folder);
  return {
    osmPbf: '/data/sibiu.osm.pbf',
    gtfs: [archive, folder],
    date: '2026-11-03',
    windowStart: '07:45',
    windowMinutes: 30,
    detailDeparture: '08:00',
    walkSpeedKmh: 4.5,
    maxMinutes: 90,
    maxRides: 3,
    stopWalkMaxMinutes: 11,
    origins: [
      { id: 'cell-a', lng: 24.15, lat: 45.79 },
      { id: 'cell-b', lng: 24.16, lat: 45.8 },
    ],
    stops: [{ id: 'g0:A', lng: 24.151, lat: 45.791 }],
    destinations: [{ id: 'center', lng: 24.152, lat: 45.797 }],
    withMatrix: true,
    withItineraries: true,
    workDir,
  };
}

describe('r5MaxMemory', () => {
  it('gives the JVM 60% of the memory limit in mebibytes', () => {
    expect(r5MaxMemory(8 * 1024 ** 3)).toBe('4915M');
  });
});

describe('containerMemoryBytes', () => {
  it('never exceeds the machine memory', () => {
    const limit = containerMemoryBytes();
    expect(limit).toBeGreaterThan(0);
    expect(limit).toBeLessThanOrEqual(totalmem());
  });
});

describe('runTransitRouting', () => {
  it('hands the job to the r5py script and reads its outputs back', async () => {
    const input = await job();
    const calls: string[][] = [];
    const result = await runTransitRouting(input, async (command, args) => {
      calls.push([command, ...args]);
      const config = JSON.parse(await readFile(args[1] ?? '', 'utf8')) as Record<string, unknown>;
      expect(config).toMatchObject({
        osm_pbf: '/data/sibiu.osm.pbf',
        walk_speed_kmh: 4.5,
        max_rides: 3,
        transport_modes: ['TRAM', 'SUBWAY', 'BUS'],
        matrix: true,
        itineraries: true,
        r5py_arguments: ['--max-memory', r5MaxMemory(containerMemoryBytes())],
      });
      expect(await readFile(String(config.origins), 'utf8')).toBe(
        'id,lng,lat\ncell-a,24.15,45.79\ncell-b,24.16,45.8\n',
      );
      const output = String(config.output_dir);
      await writeFile(
        join(output, 'walk_stops.csv'),
        'origin_id,stop_id,minutes\ncell-a,g0:A,1.5\n',
      );
      await writeFile(
        join(output, 'destinations.csv'),
        'origin_id,destination_id,transit_minutes,walk_minutes\ncell-a,center,12.5,30\ncell-b,center,,\n',
      );
      await writeFile(
        join(output, 'itineraries.csv'),
        'origin_id,destination_id,walk_minutes,wait_minutes,ride_minutes,transfers,route_id\ncell-a,center,4,3,5.5,0,T1\n',
      );
      await writeFile(join(output, 'matrix.bin'), Buffer.from([0, 0, 0, 17, 255, 255, 0, 0]));
    });

    expect(calls).toEqual([['python3', ROUTE_SCRIPT, join(input.workDir, 'job.json')]]);
    expect(result.walkToStops.get('cell-a')).toEqual([{ stopId: 'g0:A', minutes: 1.5 }]);
    expect(result.destinations.get('cell-a')?.get('center')).toEqual({
      transitMinutes: 12.5,
      walkMinutes: 30,
    });
    expect(result.destinations.get('cell-b')?.get('center')).toEqual({
      transitMinutes: null,
      walkMinutes: null,
    });
    expect(result.itineraries.get('cell-a')?.get('center')).toEqual({
      walkMinutes: 4,
      waitMinutes: 3,
      rideMinutes: 5.5,
      transfers: 0,
      routeId: 'T1',
    });
    expect(result.gtfsArchives).toEqual([
      join(input.workDir, 'routing', 'gtfs-0.zip'),
      join(input.workDir, 'routing', 'gtfs-1.zip'),
    ]);
    const rows = await readMatrixRows(result.matrixPath ?? '', 2);
    expect(rows.map((row) => [...row])).toEqual([
      [0, 0, 0, 17],
      [255, 255, 0, 0],
    ]);
  });

  it('reports a failed job with its own code', async () => {
    await expect(
      runTransitRouting(await job(), () => Promise.reject(new Error('java missing'))),
    ).rejects.toMatchObject({ code: 'transit_routing_failed' });
  });

  it('refuses a matrix of the wrong size', async () => {
    const input = await job();
    const path = join(input.workDir, 'matrix.bin');
    await writeFile(path, Buffer.from([0, 0, 0]));
    await expect(readMatrixRows(path, 2)).rejects.toMatchObject({ code: 'transit_matrix_invalid' });
  });

  it('passes the v5 walking-link rules and the per-point columns to the script', async () => {
    const input = await job();
    await runTransitRouting(
      {
        ...input,
        origins: [
          { id: 'cell-a', lng: 24.15, lat: 45.79, linkMaxM: 250 },
          { id: 'cell-b', lng: 24.16, lat: 45.8 },
        ],
        stops: [
          { id: 'g0:A', lng: 24.151, lat: 45.791, radiusM: 400 },
          { id: 'g0:B', lng: 24.152, lat: 45.792, radiusM: 0 },
        ],
        walkLink: walkLinkSettings(V5_PARAMS),
        residentialAreas: AREAS,
        originFallback: V5_PARAMS.origin_fallback,
      },
      async (_command, args) => {
        const config = JSON.parse(await readFile(args[1] ?? '', 'utf8')) as Record<string, unknown>;
        expect(config).toMatchObject({
          walk_link: { snap_max_m: 150, private_max_m: 150 },
          origin_fallback: { stop_within_m: 200, streets: 3, max_m: 150, detour_factor: 1.3 },
        });
        const walkLink = config.walk_link as Record<string, unknown>;
        expect(await readFile(String(walkLink.residential_areas), 'utf8')).toBe(AREAS);
        expect(await readFile(String(config.origins), 'utf8')).toBe(
          'id,lng,lat,link_max_m\ncell-a,24.15,45.79,250\ncell-b,24.16,45.8,\n',
        );
        expect(await readFile(String(config.stops), 'utf8')).toBe(
          'id,lng,lat,radius_m\ng0:A,24.151,45.791,400\ng0:B,24.152,45.792,0\n',
        );
        const output = String(config.output_dir);
        await writeFile(join(output, 'walk_stops.csv'), 'origin_id,stop_id,minutes\n');
        await writeFile(
          join(output, 'destinations.csv'),
          'origin_id,destination_id,transit_minutes,walk_minutes\n',
        );
        await writeFile(
          join(output, 'itineraries.csv'),
          'origin_id,destination_id,walk_minutes,wait_minutes,ride_minutes,transfers,route_id\n',
        );
      },
    );
  });

  it('leaves the v3 and v4 job without walking-link keys', async () => {
    const input = await job();
    await runTransitRouting(
      { ...input, walkLink: walkLinkSettings(TEST_PARAMS) },
      async (_command, args) => {
        const config = JSON.parse(await readFile(args[1] ?? '', 'utf8')) as Record<string, unknown>;
        expect(config).not.toHaveProperty('walk_link');
        expect(config).not.toHaveProperty('origin_fallback');
        const output = String(config.output_dir);
        await writeFile(join(output, 'walk_stops.csv'), 'origin_id,stop_id,minutes\n');
        await writeFile(
          join(output, 'destinations.csv'),
          'origin_id,destination_id,transit_minutes,walk_minutes\n',
        );
        await writeFile(
          join(output, 'itineraries.csv'),
          'origin_id,destination_id,walk_minutes,wait_minutes,ride_minutes,transfers,route_id\n',
        );
      },
    );
  });
});

describe('walking-link settings', () => {
  it('gives the longer private-alley budget only to residential points under v5', () => {
    expect(originLinkMaxM(V5_PARAMS, true)).toBe(250);
    expect(originLinkMaxM(V5_PARAMS, false)).toBeUndefined();
    expect(originLinkMaxM(TEST_PARAMS, true)).toBeUndefined();
    expect(walkLinkSettings(V5_PARAMS)).toEqual({ snap_max_m: 150, private_max_m: 150 });
  });

  it('keeps for each stop the widest radius among the lines that run', () => {
    const radii = servedStopRadii(
      [
        { stopKey: 'a', routeKey: 'r1', mode: 'bus', departuresPerHour: 6 },
        { stopKey: 'a', routeKey: 'r2', mode: 'subway', departuresPerHour: 12 },
        { stopKey: 'b', routeKey: 'r3', mode: 'tram', departuresPerHour: 0 },
        { stopKey: 'c', routeKey: 'r4', mode: 'bus', departuresPerHour: null },
      ],
      TEST_PARAMS,
    );
    expect([...radii]).toEqual([
      ['a', 800],
      ['c', 400],
    ]);
  });
});
