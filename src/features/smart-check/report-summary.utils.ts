import {
  percentileStanding,
  scoreContributions,
} from '../../../worker/src/report/score-display.ts';
import { isFlatDistribution } from '../../../worker/src/report/zone-distribution.ts';
import { type GreenPark, nearbyPark } from './green.utils';
import { REPORT_CATEGORY_KEYS } from './report.schemas';
import type { ReportCategoryKey, ReportResult } from './report.types';

export { zoneStanding, displayPercent } from '../../../worker/src/report/zone-distribution.ts';
export {
  cityPosition,
  histogramPinLayout,
  lowerShare,
  percentileStanding,
} from '../../../worker/src/report/score-display.ts';

export type ScoredCategory = {
  key: ReportCategoryKey;
  score: number;
  average: number;
  percentile: number | null;
  weight: number;
  isFlat: boolean;
  isBuiltArea: boolean;
};

export function isBuiltAreaUnit(summary: { histogram_unit?: HistogramUnit } | undefined) {
  return summary?.histogram_unit === 'built_area_pct';
}

export const CATEGORY_GROUPS = [
  { key: 'mostImportant', categories: ['accessibility', 'fifteen_minute', 'safety'] },
  { key: 'environment', categories: ['noise', 'green', 'air', 'industry'] },
  { key: 'services', categories: ['education', 'health'] },
] as const satisfies readonly { key: string; categories: readonly ReportCategoryKey[] }[];

const HIGHLIGHTS = 3;
const WEAK_POINT_BELOW = 55;
const GOOD_FROM_PERCENT = 50;
const WATCH_BELOW_SCORE = 85;
const TOP_FROM_PERCENT = 90;
const BOTTOM_BELOW_PERCENT = 10;
const DEFAULT_WALK_SPEED_KMH = 4.5;
const WALK_MINUTES = 15;

export type ReportContext = 'seismic' | 'investment';

function walkSpeedKmh(result: ReportResult): number {
  return result.sections.fifteen_minute?.walk_speed_kmh ?? DEFAULT_WALK_SPEED_KMH;
}

export function analysisRadiusKm(result: ReportResult): number {
  return Math.ceil(walkSpeedKmh(result) * (WALK_MINUTES / 60) * 10) / 10;
}

export function reportContexts(result: ReportResult): ReportContext[] {
  const { seismic, investment } = result.sections;
  return [
    ...(seismic ? (['seismic'] as const) : []),
    ...(investment ? (['investment'] as const) : []),
  ];
}

export function scoredCategories(result: ReportResult): ScoredCategory[] {
  return REPORT_CATEGORY_KEYS.flatMap((key) => {
    const summary = result.categories[key];
    if (summary?.score === null || summary?.score === undefined) return [];
    const score = Math.round(summary.score);
    return [
      {
        key,
        score,
        average: Math.round(summary.city_avg ?? score),
        percentile: summary.percentile,
        weight: summary.weight,
        isFlat: isFlatDistribution(summary),
        isBuiltArea: isBuiltAreaUnit(summary),
      },
    ];
  });
}

export type ZonePosition = 'unknown' | 'top' | 'above' | 'average' | 'below';

export function zonePosition(percentile: number | null): ZonePosition {
  if (percentile === null) return 'unknown';
  if (percentile >= 90) return 'top';
  if (percentile >= 60) return 'above';
  if (percentile >= 40) return 'average';
  return 'below';
}

export function weakestCategory(
  scored: readonly ScoredCategory[],
  hasNearbyPark = false,
): ScoredCategory | undefined {
  const lowest = scored
    .filter((item) => !(hasNearbyPark && item.key === 'green'))
    .sort((left, right) => left.score - right.score)[0];
  return lowest && lowest.score < WEAK_POINT_BELOW ? lowest : undefined;
}

export type WeakPoint = {
  weak: ScoredCategory | undefined;
  greenPark: GreenPark | undefined;
  hasNearbyPark: boolean;
};

export function weakPoint(result: ReportResult, scored: readonly ScoredCategory[]): WeakPoint {
  const park = nearbyPark(result.sections.green);
  const hasNearbyPark = park !== undefined;
  return {
    weak: weakestCategory(scored, hasNearbyPark),
    greenPark: hasNearbyPark && weakestCategory(scored)?.key === 'green' ? park : undefined,
    hasNearbyPark,
  };
}

type Ranked = { item: ScoredCategory; percent: number };

function ranked(scored: readonly ScoredCategory[]): Ranked[] {
  return scored.flatMap((item) =>
    item.isFlat || item.percentile === null ? [] : [{ item, percent: Math.round(item.percentile) }],
  );
}

export function highlights(scored: readonly ScoredCategory[]): {
  good: ScoredCategory[];
  watch: ScoredCategory[];
} {
  const candidates = ranked(scored);
  return {
    good: candidates
      .filter(({ percent }) => percent >= GOOD_FROM_PERCENT)
      .sort(
        (left, right) =>
          right.percent - left.percent ||
          right.item.score - left.item.score ||
          right.item.weight - left.item.weight,
      )
      .slice(0, HIGHLIGHTS)
      .map(({ item }) => item),
    watch: candidates
      .filter(({ percent, item }) => percent < GOOD_FROM_PERCENT && item.score < WATCH_BELOW_SCORE)
      .sort((left, right) => left.percent - right.percent || left.item.score - right.item.score)
      .slice(0, HIGHLIGHTS)
      .map(({ item }) => item),
  };
}

export function strongestCategories(
  scored: readonly ScoredCategory[],
  hasNearbyPark = false,
): ScoredCategory[] {
  const excluded = new Set(
    [weakestCategory(scored), weakestCategory(scored, hasNearbyPark)].map((item) => item?.key),
  );
  return highlights(scored)
    .good.filter((item) => !excluded.has(item.key))
    .slice(0, 2);
}

export type CardTitleKind = 'top' | 'upper' | 'lower' | 'bottom';

export function cardTitleKind(percentile: number): CardTitleKind {
  const percent = Math.round(percentile);
  if (percent >= TOP_FROM_PERCENT) return 'top';
  if (percent >= GOOD_FROM_PERCENT) return 'upper';
  if (percent >= BOTTOM_BELOW_PERCENT) return 'lower';
  return 'bottom';
}

export type StandingKind =
  | { kind: 'flat' }
  | { kind: 'none' }
  | { kind: 'best' }
  | { kind: 'worst' }
  | { kind: 'better'; percent: number };

export function standing(item: ScoredCategory): StandingKind {
  if (item.isFlat) return { kind: 'flat' };
  if (item.percentile === null) return { kind: 'none' };
  return percentileStanding(item.percentile);
}

export function isUpperHalf(place: StandingKind): boolean {
  return place.kind === 'best' || (place.kind === 'better' && place.percent >= GOOD_FROM_PERCENT);
}

export type FormationPart = { key: ReportCategoryKey; points: number };

/** Area-score contributions in tenths; the parts add up to the displayed score. */
export function formation(
  scored: readonly ScoredCategory[],
  areaScore: number,
): { parts: FormationPart[]; lost: number } {
  return scoreContributions(scored, areaScore);
}

/** The contribution a chapter shows, identical to the summary card. */
export function categoryPoints(result: ReportResult, key: ReportCategoryKey): number | null {
  if (result.zone.score === null) return null;
  const { parts } = formation(scoredCategories(result), result.zone.score);
  return parts.find((part) => part.key === key)?.points ?? null;
}

export type HistogramUnit = 'built_area_pct' | 'cells';
