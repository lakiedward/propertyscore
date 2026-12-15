import { isFlatDistribution } from './zone-distribution.ts';

export type PercentileStanding =
  { kind: 'best' } | { kind: 'worst' } | { kind: 'better'; percent: number };

const BEST_FROM = 99;
const WORST_UP_TO = 1;

/** One wording rule for "better than N%" on the site and in the PDF. */
export function percentileStanding(percentile: number): PercentileStanding {
  if (percentile >= BEST_FROM) return { kind: 'best' };
  if (percentile <= WORST_UP_TO) return { kind: 'worst' };
  return { kind: 'better', percent: Math.round(percentile) };
}

export type LowerShare =
  { kind: 'under1' } | { kind: 'over99' } | { kind: 'percent'; percent: number };

/** "X% of the city scores lower": 0 stays 0%, (0, 1) is under 1%, 100 is over 99%. */
export function lowerShare(value: number): LowerShare {
  if (value > 0 && value < 1) return { kind: 'under1' };
  const percent = Math.round(value);
  return percent > 99 ? { kind: 'over99' } : { kind: 'percent', percent };
}

export type ContributionInput<K extends string> = { key: K; score: number; weight: number };
export type Contribution<K extends string> = { key: K; points: number };

const WEIGHT_SCALE = 1_000_000;

/**
 * Splits the displayed area score across categories in tenths with the
 * largest-remainder method, so the parts add up to the score shown and
 * parts + lost is exactly 100.0. Works on integers, not floating point.
 */
export function scoreContributions<K extends string>(
  items: readonly ContributionInput<K>[],
  areaScore: number,
): { parts: Contribution<K>[]; lost: number } {
  const weights = items.map((item) => Math.max(0, Math.round(item.weight * WEIGHT_SCALE)));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (items.length === 0 || total === 0) return { parts: [], lost: 100 };
  const target = Math.min(1000, Math.max(0, Math.round(areaScore) * 10));
  const rows = items.map((item, index) => {
    const numerator = Math.round(item.score) * (weights[index] ?? 0) * 10;
    return {
      key: item.key,
      index,
      weight: weights[index] ?? 0,
      tenths: Math.floor(numerator / total),
      remainder: numerator % total,
    };
  });
  let diff = target - rows.reduce((sum, row) => sum + row.tenths, 0);
  const up = [...rows].sort(
    (a, b) => b.remainder - a.remainder || b.weight - a.weight || a.index - b.index,
  );
  const down = [...rows].sort(
    (a, b) => a.remainder - b.remainder || a.weight - b.weight || b.index - a.index,
  );
  for (let step = 0; diff > 0; step += 1) {
    const row = up[step % up.length];
    if (row) row.tenths += 1;
    diff -= 1;
  }
  for (let step = 0, idle = 0; diff < 0 && idle < down.length; step += 1) {
    const row = down[step % down.length];
    if (row && row.tenths > 0) {
      row.tenths -= 1;
      diff += 1;
      idle = 0;
    } else idle += 1;
  }
  const parts = rows
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
    .map((row) => ({ key: row.key, points: row.tenths / 10 }));
  const sum = rows.reduce((acc, row) => acc + row.tenths, 0);
  return { parts, lost: (1000 - sum) / 10 };
}

export type HistogramPinInput = {
  histogram: readonly number[];
  ownBin: number;
  /** Drawing width; bars are `width / bins` wide with 2 px gaps on each side. */
  width: number;
  /** Bottom of the bars (SVG y). */
  baseY: number;
  /** The tallest a bar may be when nothing needs room. */
  maxBarHeight: number;
  /** Highest y the pill may reach when it sits under the city-average label. */
  labelBottomY: number;
  pinWidth: number;
  pinHeight: number;
  /** Horizontal span of the "city average" label, when there is one. */
  averageLabel: { start: number; end: number } | null;
};

export type HistogramPinLayout = {
  barHeights: number[];
  pinX: number;
  pillX: number;
  /** y of the pill's bottom edge; the pointer hangs 6 px below it. */
  pillBottom: number;
  /** Connector from the pointer down to the address bar, when the pill was lifted. */
  connector: { from: number; to: number } | null;
};

// 6 chart units keep at least 4 screen px when the 340-wide mobile chart is drawn narrower.
const PIN_GAP = 6;
const POINTER = 6;
const OWN_GAP = 12;
const MIN_BAR = 3;

/**
 * Places the "address · N" pill above the tallest bar it covers horizontally,
 * at least 4 px clear, and shrinks every bar when it would not fit.
 */
export function histogramPinLayout(input: HistogramPinInput): HistogramPinLayout {
  const { histogram, ownBin, width, baseY, maxBarHeight, pinWidth, pinHeight } = input;
  const bins = Math.max(histogram.length, 1);
  const barWidth = width / bins;
  const tallest = Math.max(...histogram, 0);
  const pinX = ownBin * barWidth + barWidth / 2;
  const pillX = Math.min(width - pinWidth / 2, Math.max(pinWidth / 2, pinX));
  const left = pillX - pinWidth / 2;
  const right = pillX + pinWidth / 2;
  const isCovered = (index: number) =>
    index * barWidth + 2 < right && (index + 1) * barWidth - 2 > left;
  const share = (count: number) => (tallest === 0 ? 0 : count / tallest);
  const ownShare = share(histogram[ownBin] ?? 0);
  const coveredShare = Math.max(0, ...histogram.filter((_, i) => isCovered(i)).map(share));
  const label = input.averageLabel;
  const underLabel = label !== null && label.end > left && label.start < right;
  const ceiling = underLabel ? input.labelBottomY : 0;
  const room = baseY - ceiling - pinHeight;
  const plotHeight = Math.max(
    0,
    Math.min(
      maxBarHeight,
      ownShare > 0 ? (room - OWN_GAP) / ownShare : maxBarHeight,
      coveredShare > 0 ? (room - PIN_GAP) / coveredShare : maxBarHeight,
    ),
  );
  const barHeights = histogram.map((count) =>
    tallest === 0 ? 0 : Math.max(count > 0 ? MIN_BAR : 0, share(count) * plotHeight),
  );
  const ownHeight = barHeights[ownBin] ?? 0;
  const coveredHeight = Math.max(0, ...barHeights.filter((_, i) => isCovered(i)));
  const pillBottom = baseY - Math.max(ownHeight + OWN_GAP, coveredHeight + PIN_GAP);
  const tip = pillBottom + POINTER;
  const ownTop = baseY - ownHeight;
  return {
    barHeights,
    pinX,
    pillX,
    pillBottom,
    connector: tip < ownTop - (OWN_GAP - POINTER) - 0.5 ? { from: tip, to: ownTop } : null,
  };
}

type ZoneDistribution = Parameters<typeof isFlatDistribution>[0] & {
  score: number | null;
  percentile: number | null;
  city_avg: number | null;
};

export type CityPosition = {
  /** „Mai bine decât N% din {city}” under the score; null when there is no percentile or the city is flat. */
  standing: PercentileStanding | null;
  /** Percentiles saved before #150 count areas, not built-up area. */
  countsAreas: boolean;
  /** The note next to the band, compared on rounded values. */
  versusAverage: { kind: 'above' | 'below' | 'at' | 'flat'; average: number } | null;
};

/** One rule for the city position in the report header, on the site and in the PDF. */
export function cityPosition(zone: ZoneDistribution): CityPosition | null {
  if (zone.score === null) return null;
  const flat = isFlatDistribution(zone);
  const score = Math.round(zone.score);
  const average = zone.city_avg === null ? null : Math.round(zone.city_avg);
  return {
    standing: flat || zone.percentile === null ? null : percentileStanding(zone.percentile),
    countsAreas: zone.histogram_unit !== 'built_area_pct',
    versusAverage:
      average === null
        ? null
        : {
            kind: flat ? 'flat' : score > average ? 'above' : score < average ? 'below' : 'at',
            average,
          },
  };
}
