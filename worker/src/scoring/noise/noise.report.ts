import type { JsonObject, Sql } from '../../db/sql.ts';
import {
  nearestNoiseSources,
  noiseMapLayers,
  pointNoiseSamples,
  snapshotNoiseCoverage,
  type CityNoiseCoverage,
  type NearestNoiseSource,
} from './noise.db.ts';
import { createLogger } from '../../lib/logger.ts';
import { calibrate, parseCalibration } from '../calibration.ts';
import { noiseHeatGrid } from './noise.heat.ts';
import { assessPoint, type NoisePrecision, type PointNoise } from './noise.formula.ts';
import { parseNoiseParams, type NoiseParams } from './noise.params.ts';
import { readCellCategory, sectionParams } from '../../report/cell-category.ts';
import type { ReportSection } from '../../report/report-section.ts';

type NoiseReportMethod = 'strategic_map' | 'osm_proxy' | 'mixed';

export type NoiseReportBlock = {
  score: number | null;
  precision: NoisePrecision;
  method: NoiseReportMethod | null;
  round: number | null;
  lden: number | null;
  lnight: number | null;
  band: string | null;
  who: NoiseParams['who'];
  per_source: { kind: string; method: string; lden: number | null; lnight: number | null }[];
  sources: {
    kind: string;
    source_class: string;
    name: string | null;
    distance_m: number;
    lden_band: [number, number | null] | null;
  }[];
  map: JsonObject;
  sources_meta: { provider: string; licence: string | null; round: number; indicator: string }[];
};

export function displayBand(level: number, bands: readonly number[]): string {
  const first = bands[0];
  if (first === undefined) return 'all';
  if (level < first) return `below_${String(first)}`;
  for (let index = 1; index < bands.length; index += 1) {
    const upper = bands[index];
    const lower = bands[index - 1];
    if (upper !== undefined && lower !== undefined && level < upper) {
      return `${String(lower)}_${String(upper)}`;
    }
  }
  return `above_${String(bands[bands.length - 1] ?? first)}`;
}

function reportMethod(point: PointNoise): NoiseReportMethod | null {
  const methods = new Set(
    point.sources.filter((source) => source.lden !== null).map((source) => source.method),
  );
  if (methods.size === 0) return point.precision === 'street' ? 'strategic_map' : null;
  if (methods.size > 1) return 'mixed';
  return methods.has('strategic_map') ? 'strategic_map' : 'osm_proxy';
}

export function buildNoiseReportBlock(
  point: PointNoise,
  coverage: CityNoiseCoverage,
  sources: readonly NearestNoiseSource[],
  map: JsonObject,
  params: NoiseParams,
): NoiseReportBlock {
  const usedIds = new Set(point.datasetIds);
  const used = coverage.datasets.filter((dataset) => usedIds.has(dataset.id));
  const rounds = used.map((dataset) => dataset.round);
  const method = reportMethod(point);
  return {
    score: point.score,
    precision: point.precision,
    method: point.score === null ? null : method,
    round: rounds.length === 0 ? null : Math.max(...rounds),
    lden: point.lden === null ? null : Math.round(point.lden),
    lnight: point.lnight === null ? null : Math.round(point.lnight),
    band: point.lden === null ? null : displayBand(point.lden, params.display_bands_db),
    who: params.who,
    per_source: point.sources.map((source) => ({
      kind: source.kind,
      method: source.method,
      lden: source.lden === null ? null : Math.round(source.lden),
      lnight: source.lnight === null ? null : Math.round(source.lnight),
    })),
    sources: sources.map((source) => ({
      kind: source.kind,
      source_class: source.sourceClass,
      name: source.name,
      distance_m: source.distanceM,
      lden_band: source.ldenBand,
    })),
    map,
    sources_meta: used.map((dataset) => ({
      provider: dataset.provider,
      licence: dataset.licence,
      round: dataset.round,
      indicator: dataset.indicator,
    })),
  };
}

const MAP_DISAGREEMENT_DB = 5;

function warnWhenMapDisagrees(heat: JsonObject | null, addressLden: number | null): void {
  if (heat === null || addressLden === null) return;
  const { columns, rows, levels } = heat;
  if (typeof columns !== 'number' || typeof rows !== 'number' || !Array.isArray(levels)) return;
  const centre: unknown = levels[((rows - 1) / 2) * columns + (columns - 1) / 2];
  if (typeof centre !== 'number' || Math.abs(centre - addressLden) < MAP_DISAGREEMENT_DB) return;
  createLogger('warn', undefined, { service: 'worker' }).warn('noise map differs from address', {
    map_db: centre,
    address_db: Math.round(addressLden),
  });
}

async function heatGridOrNull(
  sql: Sql,
  input: Parameters<typeof noiseHeatGrid>[1],
  params: NoiseParams,
  addressLden: number | null,
): Promise<JsonObject | null> {
  try {
    const heat = await noiseHeatGrid(sql, input, params);
    warnWhenMapDisagrees(heat, addressLden);
    return heat;
  } catch (error) {
    createLogger('warn', undefined, { service: 'worker' }).warn('noise heat map skipped', {
      error: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    });
    return null;
  }
}

export async function assessNoiseAtAddress(
  sql: Sql,
  input: { snapshotId: string; cityId: string; location: { lon: number; lat: number } },
  params: NoiseParams,
): Promise<NoiseReportBlock> {
  const { snapshotId, cityId, location } = input;
  const coverage = await snapshotNoiseCoverage(sql, snapshotId, cityId);
  const samples = await pointNoiseSamples(
    sql,
    snapshotId,
    cityId,
    location,
    params.nearest_radius_m,
  );
  const noiseCoverage = {
    hasMaps: coverage.datasets.length > 0,
    hasProxySources: coverage.sourceCount > 0,
  };
  const point = assessPoint(samples, noiseCoverage, params);
  const sources = await nearestNoiseSources(
    sql,
    snapshotId,
    cityId,
    location,
    params.nearest_radius_m,
  );
  const layers = await noiseMapLayers(sql, snapshotId, cityId, location, params.map_clip_m);
  const heat =
    point.score === null
      ? null
      : await heatGridOrNull(
          sql,
          { snapshotId, cityId, location, coverage: noiseCoverage },
          params,
          point.lden,
        );
  const map = heat === null ? layers : { ...layers, heat };
  return buildNoiseReportBlock(point, coverage, sources, map, params);
}

export const noiseReportSection: ReportSection = {
  key: 'noise',
  addressScore: (section) => (typeof section.score === 'number' ? section.score : null),
  build: async ({ sql, snapshotId, cellId, latitude, longitude, params }) => {
    const noiseParams = parseNoiseParams(sectionParams(params, 'noise'));
    const cell = await readCellCategory(sql, snapshotId, cellId, 'noise');
    if (!cell) return null;
    const block = await assessNoiseAtAddress(
      sql,
      { snapshotId, cityId: cell.cityId, location: { lon: longitude, lat: latitude } },
      noiseParams,
    );
    const section: JsonObject = {
      schema_version: 1,
      status: block.score === null ? 'no_data' : 'scored',
      ...block,
      score: calibrate('noise', block.score, parseCalibration(params)),
      bands_db: noiseParams.display_bands_db,
      map_radius_m: noiseParams.map_clip_m,
    };
    return section;
  },
};
