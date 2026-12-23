import { rm } from 'node:fs/promises';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSql, type Sql } from '../../db/sql.ts';
import { createLogger } from '../../lib/logger.ts';
import type { ValhallaClient } from '../../routing/valhalla.ts';
import { buildSnapshot } from '../../snapshot/build-snapshot.ts';
import { hasOsmium, prepareSourcesDir } from '../../test/osm-fixture.ts';
import { limitCoveredCities } from '../../test/coverage-fixture.ts';
import { greenModule, routedWalks, scoreGreenCell } from './green.module.ts';
import { greenReportSection, walkedParks } from './green.report.ts';

const params = {
  radii_m: [300, 500, 1000],
  near_radius_m: 500,
  wide_radius_m: 1000,
  share_cap: 0.3,
  small_min_ha: 0.5,
  small_full_m: 300,
  small_zero_m: 1200,
  large_min_ha: 5,
  large_full_m: 1000,
  large_zero_m: 3000,
  canopy_cap: 0.25,
  min_polygon_ha: 0.05,
  walk_detour_factor: 1.3,
  weights: { c1: 35, c2: 15, c3: 25, c4: 15, c5: 10 },
};

describe('scoreGreenCell', () => {
  it('turns the measures into the score and an audit trail', () => {
    const row = scoreGreenCell(
      {
        cell_id: 'cell',
        shares: { '300': 0.121, '500': 0.184, '1000': 0.241 },
        nearest_small_id: 'park',
        nearest_small_m: 553.8,
        nearest_large_id: 'park',
        nearest_large_m: 553.8,
      },
      params,
    );

    expect(row.score).toBe(69);
    expect(row.inputs).toMatchObject({
      share: { '500': 0.184 },
      nearest_small: { green_area_id: 'park', walk_m: 720 },
      distance_method: 'straight_line',
      components: { c4: 1, c5: null },
    });
  });
});

describe('scoreGreenCell with v4 small parks', () => {
  // Report 106, Str. Diaconul Coressi, Sibiu: Parcul Gheorghe Țițeica (0.22 ha) is 5 m away.
  const coressi = {
    cell_id: 'address',
    shares: { '300': 0.0157, '500': 0.0063, '1000': 0.0183 },
    nearest_small_id: null,
    nearest_small_m: null,
    nearest_large_id: null,
    nearest_large_m: null,
  };
  const large = { green_area_id: 'cetatii', walk_m: 2222 };

  it('scores report 106 at 13 when the nearest small park had to be 0.5 ha (v3)', () => {
    const row = scoreGreenCell(coressi, params, {
      small: { green_area_id: 'vasile-aaron', walk_m: 1053 },
      large,
      distanceMethod: 'pedestrian_routing',
    });

    expect(row.score).toBe(13);
  });

  it('gives report 106 full near-park points and 36 once the 0.22 ha park counts (v4)', () => {
    const row = scoreGreenCell(
      coressi,
      { ...params, small_min_ha: 0.2 },
      {
        small: { green_area_id: 'titeica', walk_m: 5 },
        large,
        distanceMethod: 'pedestrian_routing',
      },
    );

    expect(row.score).toBe(36);
    expect(row.inputs).toMatchObject({ components: { c1: 0.021, c3: 1, c4: 0.389 } });
  });
});

describe('routedWalks', () => {
  const leg = (meters: number) => ({ seconds: Math.round(meters / 1.25), meters });
  const park = (key: 'small' | 'large', id: string, meters: number | null) => ({
    key,
    poi_id: id,
    lng: 24.1,
    lat: 45.8,
    straight_m: 100,
    leg: meters === null ? null : leg(meters),
  });

  it('keeps the shortest walk to each park size and ignores parks without a route', () => {
    const walks = routedWalks({
      cellId: 'cell',
      routed: [
        park('small', 'near-by-air', null),
        park('small', 'square', 640.4),
        park('small', 'garden', 410.6),
        park('large', 'forest', 2350),
      ],
    });

    expect(walks).toEqual({
      small: { green_area_id: 'garden', walk_m: 411 },
      large: { green_area_id: 'forest', walk_m: 2350 },
      distanceMethod: 'pedestrian_routing',
    });
  });

  it('scores the walked distance and records the routing method', () => {
    const measure = {
      cell_id: 'cell',
      shares: { '300': 0.121, '500': 0.184, '1000': 0.241 },
      nearest_small_id: 'park',
      nearest_small_m: 553.8,
      nearest_large_id: 'park',
      nearest_large_m: 553.8,
    };
    const walks = routedWalks({
      cellId: 'cell',
      routed: [park('small', 'park', 300), park('large', 'park', 1000)],
    });

    const row = scoreGreenCell(measure, params, walks);

    expect(row.inputs).toMatchObject({
      nearest_small: { green_area_id: 'park', walk_m: 300 },
      nearest_large: { green_area_id: 'park', walk_m: 1000 },
      distance_method: 'pedestrian_routing',
      components: { c3: 1, c4: 1 },
    });
    expect(row.score).toBeGreaterThan(scoreGreenCell(measure, params).score ?? 0);
  });

  it('gives no walking points when no park of that size can be reached', () => {
    const row = scoreGreenCell(
      {
        cell_id: 'cell',
        shares: { '500': 0, '1000': 0 },
        nearest_small_id: 'park',
        nearest_small_m: 900,
        nearest_large_id: null,
        nearest_large_m: null,
      },
      params,
      routedWalks({ cellId: 'cell', routed: [park('small', 'park', null)] }),
    );

    expect(row.inputs).toMatchObject({
      nearest_small: { green_area_id: null, walk_m: null },
      components: { c3: 0, c4: 0 },
    });
  });
});

describe('walkedParks', () => {
  const park = (id: string, distance: number) => ({
    id,
    name: id,
    kind: 'park',
    area_ha: 2,
    amenities: [],
    distance_m: distance,
    center: [24.1, 45.8] as [number, number],
  });

  it('orders the parks by the walk from the address and keeps the straight line where no route exists', () => {
    const parks = walkedParks(
      [park('river', 100), park('square', 200), park('island', 300)],
      new Map([
        ['river', { seconds: 600, meters: 750.4 }],
        ['square', { seconds: 240, meters: 290 }],
        ['island', null],
      ]),
      1.3,
    );

    expect(parks.map(({ id, walk_m }) => ({ id, walk_m }))).toEqual([
      { id: 'square', walk_m: 290 },
      { id: 'island', walk_m: 390 },
      { id: 'river', walk_m: 750 },
    ]);
    expect(parks[0]).not.toHaveProperty('distance_m');
  });

  it('uses the fastest routed fragment, not the nearest fragment or the shortest route', () => {
    const multipart = { ...park('near', 100), part_ids: ['near', 'fast', 'short', 'unreachable'] };
    const parks = walkedParks(
      [multipart],
      new Map([
        ['near', { seconds: 900, meters: 1200 }],
        ['fast', { seconds: 240, meters: 400 }],
        ['short', { seconds: 300, meters: 300 }],
        ['unreachable', null],
      ]),
      1.3,
    );

    expect(parks).toMatchObject([{ id: 'near', walk_m: 400, walk_seconds: 240 }]);
    expect(parks[0]).not.toHaveProperty('part_ids');
    expect(walkedParks([multipart], new Map(), 1.3)).toMatchObject([{ walk_m: 130 }]);
  });
});

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl || !hasOsmium())('greenModule against the local database', () => {
  let sql: Sql;
  let restoreCoverage: (() => Promise<void>) | undefined;
  let sourcesDir = '';
  let previousReady: string | undefined;
  let hadSibiuCells = false;
  let snapshotId = '';

  beforeAll(async () => {
    sql = createSql(databaseUrl ?? '');
    sourcesDir = await prepareSourcesDir('sibiu.osm', '2026-11-01');
    const [ready] = await sql<{ id: string }[]>`
      select id from public.score_snapshots where status = 'ready'
    `;
    previousReady = ready?.id;
    const [cells] = await sql<{ has_cells: boolean }[]>`
      select exists (
        select 1 from private.grid_cells g
        join public.cities c on c.id = g.city_id
        where c.slug = 'sibiu'
      ) as has_cells
    `;
    hadSibiuCells = cells?.has_cells ?? false;
    restoreCoverage = await limitCoveredCities(sql, 'sibiu');

    const result = await buildSnapshot({
      sql,
      databaseUrl: databaseUrl ?? '',
      modules: [greenModule],
      period: '2026-11-01',
      citySlugs: ['sibiu'],
      scoreKeys: [],
      sourcesDir,
      osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
      router: null,
      logger: createLogger('error', () => undefined),
    });
    snapshotId = result.snapshotId;
  });

  afterAll(async () => {
    await restoreCoverage?.();
    if (snapshotId) await sql`delete from public.score_snapshots where id = ${snapshotId}`;
    if (!hadSibiuCells) {
      await sql`
        delete from private.grid_cells
        where city_id = (select id from public.cities where slug = 'sibiu')
      `;
    }
    if (previousReady) {
      await sql`update public.score_snapshots set status = 'ready' where id = ${previousReady}`;
    }
    await sql.end({ timeout: 5 });
    await rm(sourcesDir, { recursive: true, force: true });
  });

  it('merges the public green areas with their names and amenities', async () => {
    const areas = await sql<
      { name: string | null; kind: string; area_ha: string; amenities: string[] }[]
    >`
      select name, kind::text, area_ha::text, amenities
      from private.green_areas
      where snapshot_id = ${snapshotId}
      order by area_ha desc
    `;

    expect(areas).toHaveLength(2);
    expect(areas[0]).toMatchObject({
      name: 'Parcul Sub Arini',
      kind: 'park',
      amenities: ['playground'],
    });
    expect(Number(areas[0]?.area_ha)).toBeCloseTo(12, 0);
    expect(areas[1]).toMatchObject({ name: 'Scuarul Cetății', amenities: [] });
  });

  it('scores the cells next to the park higher than the ones far away', async () => {
    const [near] = await sql<{ score: number; walk_m: number; share: number }[]>`
      select
        (cs.categories ->> 'green')::integer as score,
        (cs.inputs #>> '{green,nearest_large,walk_m}')::integer as walk_m,
        (cs.inputs #>> '{green,share,500}')::float8 as share
      from private.cell_scores cs
      join private.grid_cells g on g.id = cs.cell_id
      where cs.snapshot_id = ${snapshotId}
      order by g.center operator(extensions.<->) extensions.st_point(24.1326, 45.80035, 4326)::extensions.geography
      limit 1
    `;
    const [far] = await sql<{ score: number }[]>`
      select (cs.categories ->> 'green')::integer as score
      from private.cell_scores cs
      join private.grid_cells g on g.id = cs.cell_id
      where cs.snapshot_id = ${snapshotId}
      order by g.center operator(extensions.<->) extensions.st_point(24.08, 45.79, 4326)::extensions.geography
      limit 1
    `;

    expect(near?.walk_m).toBe(0);
    expect(near?.share).toBeGreaterThan(0.1);
    expect(near?.score).toBeGreaterThan(60);
    expect(far?.score).toBe(0);
  });

  it('describes the parks and the green around an exact address for the report', async () => {
    const address = { latitude: 45.799, longitude: 24.129 };
    const [cell] = await sql<{ cell_id: string; params: unknown }[]>`
      select cs.cell_id, v.params
      from private.cell_scores cs
      join private.grid_cells g on g.id = cs.cell_id
      join public.score_snapshots s on s.id = cs.snapshot_id
      join public.scoring_versions v on v.id = s.scoring_version_id
      where cs.snapshot_id = ${snapshotId}
      order by g.center operator(extensions.<->) extensions.st_point(${address.longitude}, ${address.latitude}, 4326)::extensions.geography
      limit 1
    `;

    const section = await greenReportSection.build({
      sql,
      snapshotId,
      cellId: cell?.cell_id ?? '',
      citySlug: 'sibiu',
      ...address,
      params: cell?.params,
      logger: createLogger('error', () => undefined),
    });

    expect(section).toMatchObject({
      schema_version: 1,
      status: 'scored',
      near_radius_m: 500,
      distance_method: 'straight_line',
      parks: [{ name: 'Parcul Sub Arini', amenities: ['playground'] }, { name: 'Scuarul Cetății' }],
      areas: { type: 'FeatureCollection' },
    });
    expect(section?.components).toHaveLength(5);
    const [nearest] = (section?.parks ?? []) as { walk_m: number }[];
    expect(nearest?.walk_m).toBeGreaterThan(50);
    expect(nearest?.walk_m).toBeLessThan(200);
  });

  it('walks from the exact address to the parks when a router is set', async () => {
    const address = { latitude: 45.799, longitude: 24.129 };
    const [cell] = await sql<{ cell_id: string; params: unknown }[]>`
      select cs.cell_id, v.params
      from private.cell_scores cs
      join private.grid_cells g on g.id = cs.cell_id
      join public.score_snapshots s on s.id = cs.snapshot_id
      join public.scoring_versions v on v.id = s.scoring_version_id
      where cs.snapshot_id = ${snapshotId}
      order by g.center operator(extensions.<->) extensions.st_point(${address.longitude}, ${address.latitude}, 4326)::extensions.geography
      limit 1
    `;
    const router: ValhallaClient = {
      matrix: ({ targets }) =>
        Promise.resolve([targets.map((_, index) => ({ seconds: 300, meters: 400 + index }))]),
      isochrones: () => Promise.resolve([]),
      route: () => Promise.resolve(null),
      tilesetDate: () => Promise.resolve(null),
    };

    const section = await greenReportSection.build({
      sql,
      router,
      snapshotId,
      cellId: cell?.cell_id ?? '',
      citySlug: 'sibiu',
      ...address,
      params: cell?.params,
      logger: createLogger('error', () => undefined),
    });

    expect(section).toMatchObject({ distance_method: 'pedestrian_routing' });
    const parks = (section?.parks ?? []) as { walk_m: number }[];
    expect(parks.length).toBeGreaterThan(0);
    expect(parks.map((park) => park.walk_m)).toEqual(parks.map((_, index) => 400 + index));
  });

  it('writes the city green figures and the OSM date', async () => {
    const [snapshot] = await sql<{ green: Record<string, unknown>; osm: string }[]>`
      select stats #> '{green,sibiu}' as green, source_dates ->> 'osm' as osm
      from public.score_snapshots
      where id = ${snapshotId}
    `;

    expect(snapshot?.osm).toBe('2026-10-31');
    expect(snapshot?.green).toMatchObject({ near_radius_m: 500, cells_no_data: 0 });
    expect(Number(snapshot?.green.avg_share_near)).toBeGreaterThan(0);
  });
});
