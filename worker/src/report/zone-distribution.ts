import { z } from 'zod';

export const histogramWeightsSchema = z
  .array(z.string().regex(/^[0-9]+$/u))
  .length(20)
  .optional();

type Distribution = {
  histogram_unit?: 'cells' | 'built_area_pct';
  histogram: readonly number[];
  histogram_weights?: readonly string[];
};

export function isFlatDistribution(
  summary: Distribution & { city_min?: number | null; city_max?: number | null },
) {
  if (summary.city_min === summary.city_max) return true;
  const weights =
    summary.histogram_unit === 'built_area_pct' ? summary.histogram_weights : undefined;
  return weights
    ? weights.filter((value) => BigInt(value) > 0n).length <= 1
    : summary.histogram.filter(Boolean).length <= 1;
}

export function displayPercent(value: number) {
  return value > 0 && value < 1 ? null : Math.round(value);
}

function areaPercent(part: bigint, total: bigint) {
  if (total === 0n || part === 0n) return 0;
  const scaled = part * 100n;
  if (scaled < total) return null;
  return Number((scaled + total / 2n) / total);
}

export function zoneStanding(zone: Distribution & { percentile: number | null }, score: number) {
  const built = zone.histogram_unit === 'built_area_pct';
  const weights = built
    ? (zone.histogram_weights?.map(BigInt) ??
      zone.histogram.map((value) => BigInt(Math.round(value * 10))))
    : undefined;
  const histogram = weights?.map(Number) ?? zone.histogram;
  const bins = Math.max(histogram.length, 1);
  const binSize = 100 / bins;
  const ownBin = Math.min(bins - 1, Math.floor(score / binSize));
  const common = { histogram, ownBin, binSize };
  if (weights) {
    const total = weights.reduce((sum, value) => sum + value, 0n);
    const atLeast = weights.slice(ownBin).reduce((sum, value) => sum + value, 0n);
    return {
      ...common,
      unit: 'built_area_pct' as const,
      hasData: total > 0n,
      belowPercent: zone.percentile,
      barShares: weights.map((value) => areaPercent(value, total)),
      atLeast: areaPercent(atLeast, total),
    };
  }
  const total = histogram.reduce((sum, count) => sum + count, 0);
  const below = histogram.slice(0, ownBin).reduce((sum, count) => sum + count, 0);
  return {
    ...common,
    unit: 'cells' as const,
    hasData: total > 0,
    total,
    belowPercent: total === 0 ? 0 : Math.floor((below / total) * 100),
    atLeast: total - below,
  };
}
