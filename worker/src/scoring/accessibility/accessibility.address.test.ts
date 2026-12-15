import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import type { Sql } from '../../db/sql.ts';
import { createLogger } from '../../lib/logger.ts';
import { routeFromAddress } from './accessibility.address.ts';
import { TEST_PARAMS } from './test-params.ts';

vi.mock('./accessibility.db.ts', () => ({
  residentialAreasGeoJson: vi.fn(() =>
    Promise.resolve('{"type":"FeatureCollection","features":[]}'),
  ),
  readRoutingBundle: vi.fn((_sql: Sql, snapshotId: string) =>
    Promise.resolve(
      snapshotId === 'with-bundle'
        ? {
            referenceDate: '2026-11-03',
            osmPbf: Buffer.from('pbf'),
            gtfsArchives: [Buffer.from('zip')],
          }
        : null,
    ),
  ),
}));

const logger = createLogger('error', () => undefined);

function input(snapshotId: string) {
  return {
    sql: {} as Sql,
    logger,
    snapshotId,
    cityId: 'city',
    address: { lng: 21.2253, lat: 45.754 },
    destinations: [{ id: 'gara', lng: 21.207, lat: 45.751 }],
    params: TEST_PARAMS,
  };
}

describe('routeFromAddress', () => {
  it('routes from the address on the network the snapshot saved', async () => {
    const { trips } = await routeFromAddress({
      ...input('with-bundle'),
      runner: async (_command, args) => {
        const job = JSON.parse(await readFile(args[1] ?? '', 'utf8')) as Record<string, unknown>;
        expect(job).toMatchObject({ date: '2026-11-03', matrix: false, itineraries: true });
        expect(await readFile(String(job.osm_pbf), 'utf8')).toBe('pbf');
        const output = String(job.output_dir);
        await writeFile(join(output, 'walk_stops.csv'), 'origin_id,stop_id,minutes\n');
        await writeFile(
          join(output, 'destinations.csv'),
          'origin_id,destination_id,transit_minutes,walk_minutes\n',
        );
        await writeFile(
          join(output, 'itineraries.csv'),
          'origin_id,destination_id,walk_minutes,wait_minutes,ride_minutes,transfers,route_id\naddress,gara,6.7,1.1,3.7,0,r18\n',
        );
      },
    });

    expect(trips.get('gara')).toEqual({
      walkMinutes: 6.7,
      waitMinutes: 1.1,
      rideMinutes: 3.7,
      transfers: 0,
      routeId: 'r18',
    });
  });

  it.each([
    [true, 'id,lng,lat,link_max_m\naddress,21.2253,45.754,250\n'],
    [false, 'id,lng,lat\naddress,21.2253,45.754\n'],
  ])(
    'under v5 walks private alleys like its cell (residential %s) and never adds fallback starts',
    async (isResidential, origins) => {
      const jobs: Record<string, unknown>[] = [];
      const areas: string[] = [];
      await routeFromAddress({
        ...input('with-bundle'),
        params: {
          ...TEST_PARAMS,
          walk_link: { snap_max_m: 150, private_max_m: 150, private_max_m_residential: 250 },
          origin_fallback: { stop_within_m: 200, streets: 3, max_m: 150, detour_factor: 1.3 },
        },
        isResidential,
        runner: async (_command, args) => {
          const job = JSON.parse(await readFile(args[1] ?? '', 'utf8')) as Record<string, unknown>;
          jobs.push(job);
          const link = job.walk_link as { residential_areas?: string };
          if (link.residential_areas) areas.push(await readFile(link.residential_areas, 'utf8'));
          expect(await readFile(String(job.origins), 'utf8')).toBe(origins);
          const output = String(job.output_dir);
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
      });
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({ walk_link: { snap_max_m: 150, private_max_m: 150 } });
      expect(jobs[0]).not.toHaveProperty('origin_fallback');
      const walkLink = jobs[0]?.walk_link as Record<string, unknown>;
      if (isResidential) {
        expect(areas).toEqual(['{"type":"FeatureCollection","features":[]}']);
      } else {
        expect(walkLink).not.toHaveProperty('residential_areas');
      }
    },
  );

  it('returns no trips when the snapshot saved no network', async () => {
    const runner = vi.fn();
    const network = await routeFromAddress({ ...input('without-bundle'), runner });
    expect(network.trips.size).toBe(0);
    expect(network.places).toEqual([]);
    expect(runner).not.toHaveBeenCalled();
  });

  it('keeps the report going when routing fails', async () => {
    const { trips } = await routeFromAddress({
      ...input('with-bundle'),
      runner: () => Promise.reject(new Error('java missing')),
    });
    expect(trips.size).toBe(0);
  });

  it('routes again once when the first attempt is killed', async () => {
    const runner = vi
      .fn<(command: string, args: readonly string[]) => Promise<void>>()
      .mockRejectedValueOnce(new Error('signal SIGKILL'))
      .mockImplementationOnce(async (_command, args) => {
        const job = JSON.parse(await readFile(args[1] ?? '', 'utf8')) as Record<string, unknown>;
        const output = String(job.output_dir);
        await writeFile(join(output, 'walk_stops.csv'), 'origin_id,stop_id,minutes\n');
        await writeFile(
          join(output, 'destinations.csv'),
          'origin_id,destination_id,transit_minutes,walk_minutes\n',
        );
        await writeFile(
          join(output, 'itineraries.csv'),
          'origin_id,destination_id,walk_minutes,wait_minutes,ride_minutes,transfers,route_id\naddress,gara,6.7,1.1,3.7,0,r18\n',
        );
      });
    const { trips } = await routeFromAddress({ ...input('with-bundle'), runner });
    expect(runner).toHaveBeenCalledTimes(2);
    expect(trips.get('gara')?.routeId).toBe('r18');
  });
});
