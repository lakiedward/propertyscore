import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import type { Sql } from '../db/sql.ts';
import { errorCode, WorkerError } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';
import type { ValhallaClient } from '../routing/valhalla.ts';
import { calibrateCellScores, parseCalibration } from '../scoring/calibration.ts';
import type { CategoryKey } from '../scoring/categories.ts';
import type { ScoreModule } from '../scoring/score-module.ts';
import type { SourceMirror } from '../sources/mirror.ts';
import { downloadOsmExtract, type OsmExtractSource } from '../sources/osm.ts';
import { markResidentialCells } from './residential.ts';
import {
  type CoveredCity,
  failSnapshot,
  finishSnapshot,
  listCoveredCities,
  prepareCityCells,
  startSnapshot,
} from './snapshot.db.ts';
import { createSnapshotLock, type SnapshotLock } from './snapshot-lock.ts';
import { snapshotInterrupted, throwIfStopped } from './stop.ts';

export type BuildSnapshotOptions = {
  sql: Sql;
  databaseUrl: string;
  modules: readonly ScoreModule[];
  period: string;
  citySlugs: readonly string[];
  scoreKeys: readonly CategoryKey[];
  allowPartialCities?: boolean;
  sourcesDir: string;
  osmExtract: OsmExtractSource;
  sourceMirror?: SourceMirror;
  router: ValhallaClient | null;
  logger: Logger;
  signal?: AbortSignal;
};

export type BuildSnapshotResult = {
  snapshotId: string;
  cities: number;
  cells: number;
  scores: CategoryKey[];
};

export const versionParamsSchema = z.looseObject({
  cell_size_m: z.number().int().min(50).max(2000),
  residential_min_share: z.number().min(0).max(1),
});

export function selectModules(
  modules: readonly ScoreModule[],
  scoreKeys: readonly CategoryKey[],
): ScoreModule[] {
  if (scoreKeys.length === 0) return [...modules];
  const unknown = scoreKeys.filter((key) => !modules.some((module) => module.key === key));
  if (unknown.length > 0) {
    throw new WorkerError('score_module_missing', `No score module for: ${unknown.join(', ')}`);
  }
  return modules.filter((module) => scoreKeys.includes(module.key));
}

export function untilStopped<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const stop = () => {
      reject(snapshotInterrupted());
    };
    signal.addEventListener('abort', stop, { once: true });
    void work.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', stop);
    });
    if (signal.aborted) stop();
  });
}

type Publication = { pending?: Promise<void> };

function succeeded(promise: Promise<unknown>): Promise<boolean> {
  return promise.then(
    () => true,
    () => false,
  );
}

async function scoreSnapshot(
  options: BuildSnapshotOptions,
  version: Awaited<ReturnType<typeof startSnapshot>>,
  cities: CoveredCity[],
  modules: readonly ScoreModule[],
  workDir: string,
  publication: Publication,
): Promise<BuildSnapshotResult> {
  const { sql, logger } = options;
  const log = (message: string, fields = {}) =>
    logger.info(message, { snapshot_id: version.snapshotId, ...fields });

  const params = versionParamsSchema.safeParse(version.params);
  if (!params.success) {
    throw new WorkerError(
      'invalid_version_params',
      'cell_size_m or residential_min_share is missing',
    );
  }
  const cellSizeM = params.data.cell_size_m;
  const extractPath = await downloadOsmExtract(
    options.osmExtract,
    options.sourcesDir,
    version.period,
  );

  let cells = 0;
  for (const city of cities) {
    throwIfStopped(options.signal);
    const seeded = await prepareCityCells(sql, version.snapshotId, city.id, cellSizeM);
    throwIfStopped(options.signal);
    const residential = await markResidentialCells({
      sql,
      snapshotId: version.snapshotId,
      city,
      extractPath,
      workDir,
      minShare: params.data.residential_min_share,
    });
    cells += seeded;
    log('city cells ready', { city: city.slug, cells: seeded, residential_cells: residential });
  }

  const sourceDates: Record<string, string> = {};
  for (const module of modules) {
    throwIfStopped(options.signal);
    log('score started', { score: module.key });
    const result = await module.run({
      sql,
      snapshotId: version.snapshotId,
      period: version.period,
      cellSizeM,
      cities,
      params: version.params[module.key],
      sourcesDir: options.sourcesDir,
      osmExtract: options.osmExtract,
      sourceMirror: options.sourceMirror,
      router: options.router,
      logger,
    });
    Object.assign(sourceDates, result.sourceDates);
    log('score finished', { score: module.key });
  }

  throwIfStopped(options.signal);
  const calibration = parseCalibration(version.params);
  if (calibration) {
    const calibrated = await calibrateCellScores(sql, version.snapshotId, calibration);
    log('scores calibrated', { cells: calibrated });
  }

  throwIfStopped(options.signal);
  publication.pending = finishSnapshot(sql, version.snapshotId, sourceDates, options.signal);
  await publication.pending;
  log('snapshot ready', { cities: cities.length, cells });
  return {
    snapshotId: version.snapshotId,
    cities: cities.length,
    cells,
    scores: modules.map((module) => module.key),
  };
}

export async function buildSnapshot(options: BuildSnapshotOptions): Promise<BuildSnapshotResult> {
  const modules = selectModules(options.modules, options.scoreKeys);
  const cities = await selectCities(options.sql, options.logger, options);

  throwIfStopped(options.signal);
  const lock = createSnapshotLock(options.databaseUrl, options.logger);
  try {
    return await buildLockedSnapshot(options, lock, modules, cities);
  } finally {
    await lock.close();
  }
}

async function buildLockedSnapshot(
  options: BuildSnapshotOptions,
  lock: SnapshotLock,
  modules: readonly ScoreModule[],
  cities: CoveredCity[],
): Promise<BuildSnapshotResult> {
  const { sql, logger } = options;
  const version = await startSnapshot(sql, lock, options.period);
  const workDir = join(options.sourcesDir, 'work', version.snapshotId);
  const publication: Publication = {};
  let work: Promise<BuildSnapshotResult> | undefined;

  try {
    throwIfStopped(options.signal);
    work = scoreSnapshot(options, version, cities, modules, workDir, publication);
    return await untilStopped(work, options.signal);
  } catch (error) {
    if (work && publication.pending && (await succeeded(publication.pending))) {
      logger.warn('snapshot published before the stop signal took effect', {
        snapshot_id: version.snapshotId,
      });
      return await work;
    }
    const code = errorCode(error);
    logger.error('snapshot failed', { snapshot_id: version.snapshotId, code });
    await failSnapshot(sql, version.snapshotId, code);
    throw error;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

export async function selectCities(
  sql: Sql,
  logger: Logger,
  options: Pick<BuildSnapshotOptions, 'citySlugs' | 'allowPartialCities'>,
): Promise<CoveredCity[]> {
  const covered = await listCoveredCities(sql, []);
  const cities =
    options.citySlugs.length === 0
      ? covered
      : covered.filter((city) => options.citySlugs.includes(city.slug));
  const selected = new Set(cities.map((city) => city.slug));
  const missing = covered.filter((city) => !selected.has(city.slug)).map((city) => city.slug);
  const unknown = options.citySlugs.filter((slug) => !selected.has(slug));
  const fields = {
    city_filter: options.citySlugs.length === 0 ? 'all' : options.citySlugs.join(','),
    covered_cities: covered.length,
    selected_cities: cities.length,
    selected: cities.map((city) => city.slug).join(','),
    missing: missing.join(','),
    unknown: unknown.join(','),
  };
  logger.info('snapshot cities selected', fields);
  if (cities.length === 0) {
    throw new WorkerError('no_covered_cities', 'No covered city matches the request');
  }
  if ((missing.length > 0 || unknown.length > 0) && !options.allowPartialCities) {
    throw new WorkerError(
      'snapshot_partial_city_selection',
      `Selected ${cities.length} of ${covered.length} covered cities; pass --allow-partial for a local partial run`,
    );
  }
  if (missing.length > 0) logger.warn('snapshot partial city selection', fields);
  return cities;
}
