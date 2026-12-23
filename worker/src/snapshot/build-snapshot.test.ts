import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createSnapshotResumeConnection, createSql, type Sql } from '../db/sql.ts';
import { createLogger } from '../lib/logger.ts';
import type { ScoreModule } from '../scoring/score-module.ts';
import { downloadCamsMonth } from '../scoring/air/cams.source.ts';
import { listStationFiles } from '../scoring/air/stations.source.ts';
import { downloadOnce, SourceUnavailableError } from '../sources/download.ts';
import { cityBoundingBox, osmExtractPath } from '../sources/osm.ts';
import { limitCoveredCities } from '../test/coverage-fixture.ts';
import { hasOsmium, prepareSourcesDir } from '../test/osm-fixture.ts';
import { launchSnapshotDockerFixture } from '../test/snapshot-docker-fixture.ts';
import { writeCategoryScores } from '../scoring/write-category-scores.ts';
import { buildCheckpointedSnapshot } from './build-checkpointed-snapshot.ts';
import { buildSnapshot, selectModules, untilStopped } from './build-snapshot.ts';
import { readSnapshotProgress, readSnapshotRequests } from './resume-journal.ts';

const silentLogger = createLogger('error', () => undefined);

const fakeGreenModule: ScoreModule = {
  key: 'green',
  run: async ({ sql, snapshotId, cellSizeM }) => {
    const cells = await sql<{ cell_id: string; position: number }[]>`
      with reference as (
        select private.find_grid_cell(d.location, ${cellSizeM}) as cell_id
        from private.key_destinations d
        join public.cities c on c.id = d.city_id
        where c.slug = 'sibiu' and d.kind = 'station' and d.is_active
      )
      select cs.cell_id, (row_number() over (order by (cs.cell_id = r.cell_id) desc, cs.cell_id) - 1)::integer as position
      from private.cell_scores cs cross join reference r
      where cs.snapshot_id = ${snapshotId}
    `;
    await writeCategoryScores(
      sql,
      snapshotId,
      'green',
      cells.map((cell) => ({
        cellId: cell.cell_id,
        score: cell.position % 2 === 0 ? 80 : null,
        inputs: { share_500: 0.2 },
      })),
    );
    return { sourceDates: { osm: '2026-11-01' } };
  },
};

describe('selectModules', () => {
  const air: ScoreModule = { key: 'air', run: () => Promise.resolve({ sourceDates: {} }) };

  it('runs every module when no score is named', () => {
    expect(selectModules([fakeGreenModule, air], [])).toEqual([fakeGreenModule, air]);
  });

  it('keeps only the named scores and refuses a score without a module', () => {
    expect(selectModules([fakeGreenModule, air], ['air'])).toEqual([air]);
    expect(() => selectModules([air], ['green'])).toThrow(
      expect.objectContaining({ code: 'score_module_missing' }),
    );
  });
});

const databaseUrl = process.env.DATABASE_URL;
const dockerObserverImage = process.env.SNAPSHOT_TEST_DOCKER_IMAGE;
if (
  dockerObserverImage &&
  (!databaseUrl || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(databaseUrl).hostname))
) {
  throw new Error('The Docker observer proof requires an isolated loopback database');
}

describe.skipIf(!databaseUrl || !hasOsmium())('buildSnapshot against the local database', () => {
  let sql: Sql;
  let restoreCoverage: (() => Promise<void>) | undefined;
  let previousReady: string | undefined;
  let hadSibiuCells = false;
  let sourcesDir = '';
  const created: string[] = [];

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
  });

  afterAll(async () => {
    await restoreCoverage?.();
    if (created.length > 0) {
      await sql`delete from public.score_snapshots where id in ${sql(created)}`;
    }
    if (!hadSibiuCells) {
      await sql`
        delete from private.grid_cells
        where city_id = (select id from public.cities where slug = 'sibiu')
      `;
    }
    if (previousReady) {
      await sql`
        update public.score_snapshots set status = 'ready' where id = ${previousReady}
      `;
    }
    await sql.end({ timeout: 5 });
    await rm(sourcesDir, { recursive: true, force: true });
  });

  it('publishes a snapshot with the module scores, zone scores and city stats', async () => {
    const result = await buildSnapshot({
      sql,
      databaseUrl: databaseUrl ?? '',
      modules: [fakeGreenModule],
      period: '2026-11-01',
      citySlugs: ['sibiu'],
      scoreKeys: [],
      sourcesDir,
      osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
      router: null,
      logger: silentLogger,
    });
    created.push(result.snapshotId);

    expect(result).toMatchObject({ cities: 1, scores: ['green'] });
    expect(result.cells).toBeGreaterThan(500);

    const [snapshot] = await sql<
      { status: string; source_dates: Record<string, string>; sibiu: Record<string, unknown> }[]
    >`
      select status, source_dates, stats -> 'cities' -> 'sibiu' as sibiu
      from public.score_snapshots
      where id = ${result.snapshotId}
    `;
    expect(snapshot?.status).toBe('ready');
    expect(snapshot?.source_dates).toEqual({ osm: '2026-11-01' });
    expect(snapshot?.sibiu).toMatchObject({
      cells: result.cells,
      categories: { green: { avg: 100, no_data: Math.floor(result.cells / 2) } },
    });
    const [raw] = await sql<{ raw: number }[]>`
      select (inputs -> 'calibration' ->> 'green')::int as raw from private.cell_scores
      where snapshot_id = ${result.snapshotId} and categories ->> 'green' is not null limit 1
    `;
    expect(raw?.raw).toBe(80);
    const residentialCells = Number(snapshot?.sibiu.residential_cells);
    expect(residentialCells).toBeGreaterThan(10);
    expect(residentialCells).toBeLessThan(result.cells / 4);

    const overall = await sql<{ overall: number | null; green: number | null }[]>`
      select overall, (categories ->> 'green')::int as green
      from private.cell_scores
      where snapshot_id = ${result.snapshotId}
    `;
    expect(overall.every((row) => row.overall === row.green)).toBe(true);
  });

  it('retries a missing OSM extract, malformed matrix and refused ADS submission only after safe takeover', async () => {
    const database = databaseUrl ?? '';
    const [active] = await sql<
      { id: string | null }[]
    >`select private.current_score_snapshot_id() as id`;
    if (!active?.id) {
      const [ready] = await sql<{ id: string }[]>`
        insert into public.score_snapshots (scoring_version_id, period, status, finished_at)
        select id, '2026-10-01', 'ready', now()
        from public.scoring_versions where kind = 'online' and is_active
        returning id
      `;
      if (!ready) throw new Error('Missing ready fixture');
      created.push(ready.id);
      if (active) active.id = ready.id;
    }
    const ledgerId = randomUUID();
    const replicaId = 'test-replica';
    const runs = new Set<string>();
    const routingRequests: string[] = [];
    let fences = 0;
    let adsSubmissions = 0;
    let osmAvailable = false;
    let invalidMatrix = true;
    let adsKey = 'expired-key';
    let adsStatusReadable = false;
    let sourceReads = 0;
    let stationReads = 0;
    const stationFile = 'https://sources.example.test/station.parquet';
    let observation = 'active';
    const period = '2026-11-01';
    const extract = await readFile(osmExtractPath(sourcesDir, period));
    const observerToken = randomUUID();
    const docker = dockerObserverImage
      ? await launchSnapshotDockerFixture(dockerObserverImage, observerToken)
      : null;
    const mockObserver = 'https://observer.example.test';
    let observerUrl = docker?.url ?? mockObserver;
    const nativeFetch = fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string, init?: RequestInit): Response | Promise<Response> => {
        const url = new URL(input);
        if (docker && url.origin === observerUrl && observerUrl !== mockObserver) {
          return nativeFetch(input, init);
        }
        if (url.hostname === 'sources.example.test') {
          sourceReads++;
          if (url.pathname === '/missing') return new Response(null, { status: 404 });
          if (url.href === stationFile) return new Response('test-station');
          return osmAvailable ? new Response(extract) : new Response(null, { status: 404 });
        }
        if (url.hostname === 'eeadmz1-downloads-api-appservice.azurewebsites.net') {
          stationReads++;
          return new Response(stationFile);
        }
        if (url.hostname === 'observer.example.test') {
          return Response.json({
            run_id: url.pathname.split('/')[2],
            replica_id: replicaId,
            state: observation,
            children_stopped: observation === 'stopped',
            restart_excluded: observation === 'stopped',
          });
        }
        if (url.hostname === 'valhalla.example.test') {
          const [, , runId, action] = url.pathname.split('/');
          if (!runId) throw new Error('Missing run');
          if (init?.method === 'PUT') {
            if (action === 'fence') fences++;
            else runs.add(runId);
            return Response.json({
              run_id: runId,
              ledger_id: ledgerId,
              state: action === 'fence' ? 'drained' : 'idle',
              admission: action === 'fence' ? 'fenced' : 'open',
              queued: 0,
              running: 0,
            });
          }
          routingRequests.push(new Headers(init?.headers).get('x-propertyscore-request') ?? '');
          expect(new Headers(init?.headers).get('x-valhalla-ledger')).toBe(ledgerId);
          expect(action).toBe('sources_to_targets');
          return Response.json({
            sources_to_targets: invalidMatrix ? [[]] : [[{ distance: 0.1, time: 12 }]],
          });
        }
        if (url.hostname === 'ads.example.test') {
          if (url.pathname.endsWith('/execution')) {
            adsSubmissions++;
            if (new Headers(init?.headers).get('PRIVATE-TOKEN') === 'expired-key') {
              return new Response(null, { status: 401 });
            }
            return Response.json({ jobID: 'accepted-ads-job', status: 'accepted' });
          }
          if (url.pathname.endsWith('/results')) {
            return Response.json({ asset: { value: { href: 'https://ads.example.test/asset' } } });
          }
          if (url.pathname === '/asset') return new Response('test-cams-raster');
          return adsStatusReadable
            ? Response.json({ status: 'successful' })
            : new Response(null, { status: 503 });
        }
        throw new Error('Unexpected test fixture endpoint');
      }),
    );

    const green = vi.fn(fakeGreenModule.run);
    const air: ScoreModule = {
      key: 'air',
      async run(context) {
        const matrix = {
          sources: [{ lat: 45.79, lng: 24.12 }],
          targets: [{ lat: 45.8, lng: 24.13 }],
          costing: 'auto' as const,
        };
        await context.sql.begin(async (tx) => {
          for await (const rows of tx`select n from generate_series(1, 2) as n`.cursor(1)) {
            expect(rows).toHaveLength(1);
            expect(
              await Promise.all([context.router?.matrix(matrix), context.router?.matrix(matrix)]),
            ).toEqual([[[{ meters: 100, seconds: 12 }]], [[{ meters: 100, seconds: 12 }]]]);
            expect(await context.sql`select 1 as value`).toEqual([{ value: 1 }]);
          }
        });
        expect(context.camsCheckpoint).toBeDefined();
        expect(
          await listStationFiles({
            dataset: 'eea_e1a',
            countryCode: 'RO',
            pollutants: ['pm25'],
            start: '2026-10-01',
            end: period,
          }),
        ).toEqual([stationFile]);
        const stationPath = join(context.sourcesDir, 'station.parquet');
        await expect(
          Promise.all([
            downloadOnce(stationFile, stationPath),
            downloadOnce(stationFile, stationPath),
          ]),
        ).resolves.toEqual([stationPath, stationPath]);
        await expect(
          downloadOnce('https://sources.example.test/missing', join(context.sourcesDir, 'missing')),
        ).rejects.toBeInstanceOf(SourceUnavailableError);
        const file = await downloadCamsMonth({
          apiUrl: 'https://ads.example.test/api',
          apiKey: adsKey,
          pollutant: 'pm25',
          month: '2026-10-01',
          sourcesDir: context.sourcesDir,
          checkpoint: context.camsCheckpoint,
          sleep: () => Promise.resolve(),
        });
        expect(await readFile(file, 'utf8')).toBe('test-cams-raster');
        return { sourceDates: { cams: '2026-10-01' } };
      },
    };
    const settings = {
      SNAPSHOT_SESSION_DATABASE_URL: database,
      SNAPSHOT_INPUT_REVISION: 'a'.repeat(64),
      SNAPSHOT_REPLICA_ID: replicaId,
      SNAPSHOT_VALHALLA_URL: 'https://valhalla.example.test',
      SNAPSHOT_VALHALLA_CONTROL_TOKEN: 'c'.repeat(64),
      SNAPSHOT_VALHALLA_ROUTING_TOKEN: 'r'.repeat(64),
      SNAPSHOT_REPLICA_INSPECTOR_URL: mockObserver,
      SNAPSHOT_REPLICA_INSPECTOR_TOKEN: observerToken,
    };
    const options = {
      modules: [{ ...fakeGreenModule, run: green }, air],
      period,
      citySlugs: [],
      scoreKeys: [],
      sourcesDir,
      sourceConfiguration: [],
      settings,
      osmExtract: { url: 'https://sources.example.test/osm.pbf', apiKey: null },
      ads: { apiUrl: 'https://ads.example.test/api', apiKey: 'test-key' },
      signal: new AbortController().signal,
      logger: silentLogger,
    };
    const run = async (resumeId: string | null) => {
      const connection = createSnapshotResumeConnection(database, () => undefined);
      try {
        return await buildCheckpointedSnapshot({
          ...options,
          settings: {
            ...settings,
            SNAPSHOT_REPLICA_INSPECTOR_URL: observerUrl,
            ...(docker && resumeId === null
              ? {
                  SNAPSHOT_EXECUTION_ID: docker.identity.run_id,
                  SNAPSHOT_REPLICA_ID: docker.identity.replica_id,
                }
              : {}),
          },
          ads: { ...options.ads, apiKey: adsKey },
          resumeId,
          sql,
          journalSql: connection,
        });
      } finally {
        await connection.end({ timeout: 0 });
      }
    };

    try {
      await expect(run(null)).rejects.toMatchObject({ code: 'source_download_failed' });
      const [interrupted] = await sql<{ id: string }[]>`
        select id from public.score_snapshots where status = 'building'
      `;
      if (!interrupted) throw new Error('Missing interrupted snapshot');
      created.push(interrupted.id);
      expect(await readSnapshotRequests(sql, interrupted.id, null)).toContainEqual(
        expect.objectContaining({
          step_key: 'source:osm',
          attempt: 1,
          state: 'failed',
          artifact_sha256: null,
        }),
      );
      osmAvailable = true;
      expect(await sql`select private.current_score_snapshot_id() as id`).toEqual([active]);
      const expectBlocked = async () => {
        await expect(run(interrupted.id)).rejects.toMatchObject({
          code: 'snapshot_stop_unconfirmed',
        });
        const progress = await readSnapshotProgress(sql, interrupted.id);
        expect(progress?.generations).toHaveLength(1);
        expect(await sql`select private.current_score_snapshot_id() as id`).toEqual([active]);
        expect(runs.size).toBe(1);
        expect(sourceReads).toBe(1);
        expect(routingRequests).toHaveLength(0);
        expect(fences).toBe(0);
        expect(adsSubmissions).toBe(0);
      };
      if (docker) {
        await expect
          .poll(async () => (await docker.descendants()).length)
          .toBeGreaterThanOrEqual(4);
        const progress = await readSnapshotProgress(sql, interrupted.id);
        expect(progress?.generations[0]).toMatchObject({
          id: docker.identity.run_id,
          replica_id: docker.identity.replica_id,
        });
      }
      await expectBlocked();
      if (docker) {
        const processes = await docker.descendants();
        expect(processes).toHaveLength(4);
        expect(processes.every(({ identity }) => typeof identity === 'string')).toBe(true);
        expect(await docker.killRunner()).toBe('exited 0');
        for (const { pid, identity } of processes) {
          await expect.poll(() => docker.processIdentity(pid)).not.toBe(identity);
        }
        await expectBlocked();
        await docker.disconnectEngine();
        await expect(docker.retire()).rejects.toThrow('Docker did not confirm the operation');
        await expectBlocked();
        await docker.restoreEngine();
        const retireWithoutProof = await docker.saveRegistryBeforeRetirement();
        await expect(docker.retireInterruptedAfterRemoval()).rejects.toMatchObject({
          signal: 'SIGKILL',
        });
        await expect(docker.restartRunner()).rejects.toThrow('No such container');
        await expectBlocked();
        await expect(retireWithoutProof()).rejects.toThrow('No durable stop proof');
        await docker.retire();
        await docker.retire();
        await docker.disconnectEngine();
        await expectBlocked();
        await docker.restoreEngine();
        await docker.stopVerifier();
        await expectBlocked();
        await docker.startVerifier();
        const proofUrl = `${observerUrl}/runs/${docker.identity.run_id}`;
        expect((await fetch(proofUrl)).status).toBe(401);
        expect(
          (
            await fetch(proofUrl, {
              method: 'POST',
              headers: { authorization: `Bearer ${observerToken}` },
            })
          ).ok,
        ).toBe(false);
        await docker.stopObserver();
        await expectBlocked();
        observerUrl = await docker.startObserver();
      }

      observation = 'stopped';
      await expect(run(interrupted.id)).rejects.toMatchObject({ code: 'walk_routing_invalid' });
      observerUrl = mockObserver;
      expect(await readSnapshotRequests(sql, interrupted.id, null)).toContainEqual(
        expect.objectContaining({
          provider: 'valhalla',
          state: 'unconfirmed',
          artifact_sha256: null,
        }),
      );
      expect(await sql`select private.current_score_snapshot_id() as id`).toEqual([active]);
      invalidMatrix = false;
      await expect(run(interrupted.id)).rejects.toMatchObject({ code: 'cams_submission_rejected' });
      expect(await readSnapshotRequests(sql, interrupted.id, null)).toContainEqual(
        expect.objectContaining({
          provider: 'ads',
          attempt: 1,
          state: 'rejected',
          upstream_id: null,
          rejection_status: 401,
        }),
      );
      expect(await sql`select private.current_score_snapshot_id() as id`).toEqual([active]);
      adsKey = 'test-key';
      await expect(run(interrupted.id)).rejects.toMatchObject({ code: 'cams_request_failed' });
      expect(await readSnapshotRequests(sql, interrupted.id, null)).toContainEqual(
        expect.objectContaining({
          provider: 'ads',
          attempt: 2,
          state: 'accepted',
          upstream_id: 'accepted-ads-job',
        }),
      );
      expect(await sql`select private.current_score_snapshot_id() as id`).toEqual([active]);
      adsStatusReadable = true;
      const resumed = await run(interrupted.id);
      expect(resumed).toMatchObject({ snapshotId: interrupted.id, scores: ['green', 'air'] });
      const progress = await readSnapshotProgress(sql, interrupted.id);
      expect(progress).toMatchObject({
        snapshot_status: 'ready',
        routing_pending: false,
        requests: {
          unconfirmed: 0,
          accepted: 0,
          discarded: 1,
          failed: 2,
          rejected: 1,
          succeeded: 5,
        },
      });
      expect(progress?.generations).toHaveLength(5);
      expect(progress?.steps.map((step) => step.completed_by)).toEqual([
        progress?.generations[1]?.id,
        progress?.generations[1]?.id,
        progress?.generations[1]?.id,
        progress?.generations[4]?.id,
      ]);
      const requests = await readSnapshotRequests(sql, interrupted.id, null);
      expect(routingRequests).toEqual([
        requests.find((request) => request.provider === 'valhalla' && request.state === 'discarded')
          ?.id,
        requests.find((request) => request.provider === 'valhalla' && request.state === 'succeeded')
          ?.id,
      ]);
      expect(adsSubmissions).toBe(2);
      expect(requests).toContainEqual(
        expect.objectContaining({
          provider: 'ads',
          attempt: 2,
          state: 'succeeded',
          upstream_id: 'accepted-ads-job',
        }),
      );
      expect(sourceReads).toBe(4);
      expect(stationReads).toBe(1);
      expect(
        requests.find(({ step_key, attempt }) => step_key === 'source:osm' && attempt === 2),
      ).toMatchObject({
        step_key: 'source:osm',
        state: 'succeeded',
        artifact_sha256: expect.stringMatching(/^[a-f0-9]{64}$/) as unknown,
      });
      expect(green).toHaveBeenCalledOnce();
      expect(await sql`select private.current_score_snapshot_id() as id`).toEqual([
        { id: interrupted.id },
      ]);
    } finally {
      vi.unstubAllGlobals();
      await docker?.cleanup();
    }
  });

  it('gives a score module the box around a city coverage area', async () => {
    const [sibiu] = await sql<{ id: string }[]>`select id from public.cities where slug = 'sibiu'`;
    const box = await cityBoundingBox(sql, sibiu?.id ?? '');

    expect(box.west).toBeLessThan(24.12558);
    expect(box.east).toBeGreaterThan(24.12558);
    expect(box.south).toBeLessThan(45.79833);
    expect(box.north).toBeGreaterThan(45.79833);
    expect(box.east - box.west).toBeLessThan(0.2);
  });

  it('logs the city selection and refuses a partial one before starting a snapshot', async () => {
    const lines: string[] = [];
    const [before] = await sql<
      { count: number }[]
    >`select count(*)::int as count from public.score_snapshots`;
    await expect(
      buildSnapshot({
        sql,
        databaseUrl: databaseUrl ?? '',
        modules: [fakeGreenModule],
        period: '2026-11-01',
        citySlugs: ['sibiu', 'timisoara'],
        scoreKeys: [],
        sourcesDir,
        osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
        router: null,
        logger: createLogger('info', (line) => lines.push(line)),
      }),
    ).rejects.toMatchObject({ code: 'snapshot_partial_city_selection' });
    const [after] = await sql<
      { count: number }[]
    >`select count(*)::int as count from public.score_snapshots`;
    expect(after?.count).toBe(before?.count);
    expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>)).toContainEqual(
      expect.objectContaining({
        message: 'snapshot cities selected',
        city_filter: 'sibiu,timisoara',
        selected: 'sibiu',
        unknown: 'timisoara',
      }),
    );
  });

  it('refuses a selection that leaves out a covered city before starting a snapshot', async () => {
    const lines: string[] = [];
    await sql`update public.cities set has_online_coverage = true where slug = 'timisoara'`;
    try {
      const [before] = await sql<
        { count: number }[]
      >`select count(*)::int as count from public.score_snapshots`;
      await expect(
        buildSnapshot({
          sql,
          databaseUrl: databaseUrl ?? '',
          modules: [fakeGreenModule],
          period: '2026-11-01',
          citySlugs: ['sibiu'],
          scoreKeys: [],
          sourcesDir,
          osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
          router: null,
          logger: createLogger('info', (line) => lines.push(line)),
        }),
      ).rejects.toMatchObject({ code: 'snapshot_partial_city_selection' });
      const [after] = await sql<
        { count: number }[]
      >`select count(*)::int as count from public.score_snapshots`;
      expect(after?.count).toBe(before?.count);
      expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>)).toContainEqual(
        expect.objectContaining({
          message: 'snapshot cities selected',
          city_filter: 'sibiu',
          covered_cities: 2,
          selected_cities: 1,
          selected: 'sibiu',
          missing: 'timisoara',
          unknown: '',
        }),
      );
    } finally {
      await sql`update public.cities set has_online_coverage = false where slug = 'timisoara'`;
    }
  });

  it('marks the snapshot failed with the module error code', async () => {
    const failing: ScoreModule = {
      key: 'air',
      run: () => Promise.reject(Object.assign(new Error('source_missing'), { code: 'P0001' })),
    };

    await expect(
      buildSnapshot({
        sql,
        databaseUrl: databaseUrl ?? '',
        modules: [failing],
        period: '2026-11-01',
        citySlugs: ['sibiu'],
        scoreKeys: [],
        sourcesDir,
        osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
        router: null,
        logger: silentLogger,
      }),
    ).rejects.toThrow('source_missing');

    const [failed] = await sql<{ id: string; error_code: string }[]>`
      select id, error_code from public.score_snapshots
      where status = 'failed'
      order by created_at desc
      limit 1
    `;
    if (failed) created.push(failed.id);
    expect(failed?.error_code).toBe('source_missing');
  });

  it('starts no candidate when the stop signal came first', async () => {
    const controller = new AbortController();
    controller.abort();
    const [before] = await sql<{ count: number }[]>`
      select count(*)::integer as count from public.score_snapshots
    `;

    await expect(
      buildSnapshot({
        sql,
        databaseUrl: databaseUrl ?? '',
        modules: [fakeGreenModule],
        period: '2026-11-01',
        citySlugs: ['sibiu'],
        scoreKeys: [],
        sourcesDir,
        osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
        router: null,
        logger: silentLogger,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: 'snapshot_interrupted' });

    const [after] = await sql<{ count: number }[]>`
      select count(*)::integer as count from public.score_snapshots
    `;
    expect(after?.count).toBe(before?.count);
  });

  it('fails the candidate and downloads nothing when the stop signal came while it started', async () => {
    const controller = new AbortController();
    const signalOnStart = new Proxy(sql, {
      apply(target, thisArg, args: unknown[]) {
        const query = Reflect.apply(target, thisArg, args) as Promise<unknown>;
        const strings = args[0];
        if (Array.isArray(strings) && strings.join('').includes('join public.scoring_versions')) {
          return query.then((rows) => {
            controller.abort();
            return rows;
          });
        }
        return query;
      },
    });
    const download = vi.fn(() => Promise.resolve(new Response('missing', { status: 404 })));
    vi.stubGlobal('fetch', download);

    try {
      await expect(
        buildSnapshot({
          sql: signalOnStart,
          databaseUrl: databaseUrl ?? '',
          modules: [fakeGreenModule],
          period: '2026-10-01',
          citySlugs: ['sibiu'],
          scoreKeys: [],
          sourcesDir,
          osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
          router: null,
          logger: silentLogger,
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ code: 'snapshot_interrupted' });
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      vi.unstubAllGlobals();
    }

    const [failed] = await sql<{ id: string; status: string; error_code: string }[]>`
      select id, status, error_code from public.score_snapshots
      order by created_at desc
      limit 1
    `;
    if (failed) created.push(failed.id);
    expect(controller.signal.aborted).toBe(true);
    expect(failed).toMatchObject({ status: 'failed', error_code: 'snapshot_interrupted' });
    expect(download).not.toHaveBeenCalled();
  });

  it('starts the next build after a worker process was killed without a chance to report', async () => {
    const silentSource = createServer(() => undefined);
    await new Promise<void>((resolve) => silentSource.listen(0, '127.0.0.1', resolve));
    const address = silentSource.address();
    if (address === null || typeof address === 'string') throw new Error('No test port');
    const killedSourcesDir = await mkdtemp(join(tmpdir(), 'propertyscore-killed-'));
    const worker = spawn(process.execPath, ['src/main.ts', 'build-snapshot'], {
      cwd: join(import.meta.dirname, '..', '..'),
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: databaseUrl,
        SOURCES_DIR: killedSourcesDir,
        OSM_EXTRACT_URL: `https://127.0.0.1:${address.port}/romania.osm.pbf`,
      },
      stdio: 'ignore',
    });
    const exited = once(worker, 'exit');
    const nextBuild = () =>
      buildSnapshot({
        sql,
        databaseUrl: databaseUrl ?? '',
        modules: [fakeGreenModule],
        period: '2026-11-01',
        citySlugs: ['sibiu'],
        scoreKeys: [],
        sourcesDir,
        osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
        router: null,
        logger: silentLogger,
      });
    const readBuilding = () => sql<{ id: string }[]>`
      select id from public.score_snapshots where status = 'building'
    `;

    try {
      await expect.poll(async () => (await readBuilding()).length, { timeout: 20_000 }).toBe(1);
      const [killed] = await readBuilding();
      if (!killed) throw new Error('The worker process started no snapshot');
      created.push(killed.id);
      await expect(nextBuild()).rejects.toMatchObject({ message: 'snapshot_already_building' });

      worker.kill('SIGKILL');
      expect(await exited).toEqual([null, 'SIGKILL']);
      expect(await readBuilding()).toEqual([{ id: killed.id }]);
      await expect
        .poll(async () => (await sql`select private.score_snapshot_lock_holders()`).length)
        .toBe(0);

      const next = await nextBuild();
      created.push(next.snapshotId);
      expect(
        await sql`
          select id, status, error_code from public.score_snapshots
          where id in (${killed.id}, ${next.snapshotId})
          order by started_at
        `,
      ).toEqual([
        { id: killed.id, status: 'failed', error_code: 'abandoned' },
        { id: next.snapshotId, status: 'ready', error_code: null },
      ]);
    } finally {
      worker.kill('SIGKILL');
      silentSource.close();
      await rm(killedSourcesDir, { recursive: true, force: true });
    }
  });

  it('marks the snapshot failed when the build is stopped by a signal', async () => {
    const controller = new AbortController();
    let release: () => void = () => undefined;
    let isFollowerRun = false;
    const stalled: ScoreModule = {
      key: 'air',
      run: () => {
        controller.abort();
        return new Promise((resolve) => {
          release = () => {
            resolve({ sourceDates: {} });
          };
        });
      },
    };
    const follower: ScoreModule = {
      key: 'noise',
      run: () => {
        isFollowerRun = true;
        return Promise.resolve({ sourceDates: {} });
      },
    };

    await expect(
      buildSnapshot({
        sql,
        databaseUrl: databaseUrl ?? '',
        modules: [stalled, follower],
        period: '2026-11-01',
        citySlugs: ['sibiu'],
        scoreKeys: [],
        sourcesDir,
        osmExtract: { url: 'https://example.test/romania.osm.pbf', apiKey: null },
        router: null,
        logger: silentLogger,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: 'snapshot_interrupted' });
    release();
    await new Promise((resolve) => setImmediate(resolve));

    const [failed] = await sql<{ id: string; status: string; error_code: string }[]>`
      select id, status, error_code from public.score_snapshots
      order by created_at desc
      limit 1
    `;
    if (failed) created.push(failed.id);
    expect(failed).toMatchObject({ status: 'failed', error_code: 'snapshot_interrupted' });
    expect(isFollowerRun).toBe(false);
  });
});

describe('untilStopped', () => {
  it('settles with the work when no stop arrives', async () => {
    await expect(untilStopped(Promise.resolve(3), new AbortController().signal)).resolves.toBe(3);
    await expect(untilStopped(Promise.resolve(4), undefined)).resolves.toBe(4);
  });

  it('rejects as interrupted on a stop, also one that came before', async () => {
    const controller = new AbortController();
    const pending = untilStopped(new Promise(() => undefined), controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'snapshot_interrupted' });
    await expect(untilStopped(Promise.resolve(1), controller.signal)).rejects.toMatchObject({
      code: 'snapshot_interrupted',
    });
  });

  it('handles the abandoned work when it fails after an earlier stop', async () => {
    const controller = new AbortController();
    controller.abort();
    let fail: (error: Error) => void = () => undefined;
    const work = new Promise<number>((_resolve, reject) => {
      fail = reject;
    });
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);

    try {
      await expect(untilStopped(work, controller.signal)).rejects.toMatchObject({
        code: 'snapshot_interrupted',
      });
      fail(new Error('source_missing'));
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      process.off('unhandledRejection', unhandled);
    }

    expect(unhandled).not.toHaveBeenCalled();
  });
});
