import { describe, expect, it } from 'vitest';
import {
  cityPosition,
  histogramPinLayout,
  lowerShare,
  percentileStanding,
  scoreContributions,
} from './score-display.ts';

describe('percentileStanding', () => {
  it.each([
    [100, { kind: 'best' }],
    [99, { kind: 'best' }],
    [98, { kind: 'better', percent: 98 }],
    [2, { kind: 'better', percent: 2 }],
    [1, { kind: 'worst' }],
    [0, { kind: 'worst' }],
  ])('words percentile %d', (percentile, expected) => {
    expect(percentileStanding(percentile)).toEqual(expected);
  });
});

describe('lowerShare', () => {
  it.each([
    [0, { kind: 'percent', percent: 0 }],
    [0.4, { kind: 'under1' }],
    [0.99, { kind: 'under1' }],
    [1, { kind: 'percent', percent: 1 }],
    [93, { kind: 'percent', percent: 93 }],
    [99, { kind: 'percent', percent: 99 }],
    [100, { kind: 'over99' }],
  ])('words %d% of the city scoring lower', (value, expected) => {
    expect(lowerShare(value)).toEqual(expected);
  });
});

// Report no. 140 (Bd. Unirii 20, București): area score 73. Safety and air tie on the
// remainder (0.05); safety weighs more, so it gets the last tenth and air stays at 3.0.
const REPORT_140 = [
  { key: 'safety', score: 69, weight: 15 },
  { key: 'accessibility', score: 80, weight: 20 },
  { key: 'fifteen_minute', score: 82, weight: 18 },
  { key: 'green', score: 72, weight: 10 },
  { key: 'noise', score: 23, weight: 12 },
  { key: 'air', score: 61, weight: 5 },
  { key: 'industry', score: 90, weight: 5 },
  { key: 'education', score: 97, weight: 8 },
  { key: 'health', score: 93, weight: 7 },
] as const;

const tenths = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + Math.round(value * 10), 0);

describe('scoreContributions', () => {
  it('adds up to the displayed score and to exactly 100 with the lost part (report 140)', () => {
    const { parts, lost } = scoreContributions(REPORT_140, 73);

    expect(Object.fromEntries(parts.map((part) => [part.key, part.points]))).toEqual({
      accessibility: 16,
      fifteen_minute: 14.8,
      safety: 10.4,
      noise: 2.8,
      green: 7.2,
      education: 7.8,
      health: 6.5,
      air: 3,
      industry: 4.5,
    });
    expect(tenths(parts.map((part) => part.points))).toBe(730);
    expect(lost).toBe(27);
    expect(tenths([...parts.map((part) => part.points), lost])).toBe(1000);
    expect(parts.map((part) => part.key).slice(0, 3)).toEqual([
      'accessibility',
      'fifteen_minute',
      'safety',
    ]);
  });

  it('takes tenths back from the smallest remainders when the exact sum is above the score', () => {
    const items = [
      { key: 'a', score: 76, weight: 1 },
      { key: 'b', score: 77, weight: 1 },
      { key: 'c', score: 78, weight: 1 },
    ];
    // Exact parts 25.33 + 25.67 + 26.00 = 77.0, displayed score 76: 0.9 to take back.
    const { parts, lost } = scoreContributions(items, 76);

    expect(tenths(parts.map((part) => part.points))).toBe(760);
    expect(lost).toBe(24);
    expect(Object.fromEntries(parts.map((part) => [part.key, part.points]))).toEqual({
      a: 25,
      b: 25.3,
      c: 25.7,
    });
  });

  it('never takes a part below zero', () => {
    const { parts, lost } = scoreContributions(
      [
        { key: 'a', score: 0, weight: 1 },
        { key: 'b', score: 2, weight: 1 },
      ],
      0,
    );

    expect(parts.every((part) => part.points >= 0)).toBe(true);
    expect(tenths(parts.map((part) => part.points))).toBe(0);
    expect(lost).toBe(100);
  });
});

const BASE = {
  width: 640,
  baseY: 224,
  maxBarHeight: 182,
  labelBottomY: 34,
  pinWidth: 96,
  pinHeight: 24,
  averageLabel: null,
};
const bars = (overrides: Record<number, number>) =>
  Array.from({ length: 20 }, (_, index) => overrides[index] ?? 1);

function clearance(layout: ReturnType<typeof histogramPinLayout>, histogramWidth = 640) {
  const barWidth = histogramWidth / 20;
  const left = layout.pillX - BASE.pinWidth / 2;
  const right = layout.pillX + BASE.pinWidth / 2;
  return Math.min(
    ...layout.barHeights.flatMap((height, index) =>
      index * barWidth + 2 < right && (index + 1) * barWidth - 2 > left
        ? [BASE.baseY - height - layout.pillBottom]
        : [],
    ),
  );
}

describe('histogramPinLayout', () => {
  it('lifts the pill above a taller neighbour it covers and links it to the address bar (report 140)', () => {
    const histogram = [
      0, 0, 0, 0, 0.8, 3.9, 7.3, 10.6, 8.7, 7.4, 8.3, 8, 9.8, 16.7, 14.7, 3.7, 0.2, 0, 0, 0,
    ];
    const layout = histogramPinLayout({ ...BASE, histogram, ownBin: 14 });

    expect(clearance(layout)).toBeGreaterThanOrEqual(4);
    expect(layout.barHeights[13]).toBe(BASE.maxBarHeight);
    expect(layout.pinX).toBe(14 * 32 + 16);
    expect(layout.connector).toEqual({
      from: layout.pillBottom + 6,
      to: 224 - (layout.barHeights[14] ?? 0),
    });
  });

  it('keeps the pill right above its own bar when that bar is the tallest it covers', () => {
    const layout = histogramPinLayout({ ...BASE, histogram: bars({ 9: 20 }), ownBin: 9 });

    expect(layout.pillBottom).toBe(224 - BASE.maxBarHeight - 12);
    expect(layout.connector).toBeNull();
    expect(clearance(layout)).toBeGreaterThanOrEqual(4);
  });

  it('keeps the pill inside the chart for the first and the last bar', () => {
    const first = histogramPinLayout({ ...BASE, histogram: bars({ 1: 10 }), ownBin: 0 });
    const last = histogramPinLayout({ ...BASE, histogram: bars({ 18: 10 }), ownBin: 19 });

    expect(first.pillX).toBe(48);
    expect(first.pinX).toBe(16);
    expect(last.pillX).toBe(640 - 48);
    expect(last.pinX).toBe(640 - 16);
    expect(clearance(first)).toBeGreaterThanOrEqual(4);
    expect(clearance(last)).toBeGreaterThanOrEqual(4);
    expect(first.connector).not.toBeNull();
  });

  it('shrinks every bar to keep the pill under the city-average label', () => {
    const histogram = bars({ 10: 20, 11: 18 });
    const layout = histogramPinLayout({
      ...BASE,
      histogram,
      ownBin: 11,
      averageLabel: { start: 200, end: 350 },
    });

    expect(layout.pillBottom - BASE.pinHeight).toBeGreaterThanOrEqual(BASE.labelBottomY);
    expect(clearance(layout)).toBeGreaterThanOrEqual(4);
    expect(layout.barHeights[10]).toBeLessThan(BASE.maxBarHeight);
    expect((layout.barHeights[10] ?? 0) / (layout.barHeights[11] ?? 1)).toBeCloseTo(20 / 18);
  });

  it('keeps full height on a narrow chart when the label is elsewhere', () => {
    const layout = histogramPinLayout({
      ...BASE,
      width: 340,
      histogram: bars({ 13: 17, 14: 15 }),
      ownBin: 14,
      averageLabel: { start: 30, end: 180 },
    });

    expect(layout.barHeights[13]).toBe(BASE.maxBarHeight);
    expect(clearance(layout, 340)).toBeGreaterThanOrEqual(4);
  });
});

describe('cityPosition', () => {
  const spread = [0, 0, 0, 0, 0, 0, 0, 5, 10, 20, 30, 20, 10, 5, 0, 0, 0, 0, 0, 0];
  const zone = {
    score: 61.4,
    percentile: 72.4,
    city_avg: 54.2,
    city_min: 12,
    city_max: 81,
    histogram: spread,
    histogram_unit: 'built_area_pct' as const,
  };

  it('puts the address above the city average and reports the built-up share', () => {
    expect(cityPosition(zone)).toEqual({
      standing: { kind: 'better', percent: 72 },
      countsAreas: false,
      versusAverage: { kind: 'above', average: 54 },
    });
  });

  it.each([
    [53.6, 54.4, 'at'],
    [53.4, 54.2, 'below'],
    [54.6, 54.4, 'above'],
  ] as const)('compares %d with an average of %d on rounded values: %s', (score, average, kind) => {
    expect(cityPosition({ ...zone, score, city_avg: average })?.versusAverage?.kind).toBe(kind);
  });

  it('uses the best and weakest wording from percentileStanding', () => {
    expect(cityPosition({ ...zone, percentile: 99.2 })?.standing).toEqual({ kind: 'best' });
    expect(cityPosition({ ...zone, percentile: 0.6 })?.standing).toEqual({ kind: 'worst' });
  });

  it('counts areas for reports saved before the built-up share', () => {
    expect(cityPosition({ ...zone, histogram_unit: undefined })?.countsAreas).toBe(true);
    expect(cityPosition({ ...zone, histogram_unit: 'cells' })?.countsAreas).toBe(true);
  });

  it('has no position line without a percentile or in a flat city, and keeps the plain average', () => {
    expect(cityPosition({ ...zone, percentile: null })?.standing).toBeNull();
    const flat = cityPosition({ ...zone, city_min: 40, city_max: 40 });
    expect(flat?.standing).toBeNull();
    expect(flat?.versusAverage).toEqual({ kind: 'flat', average: 54 });
  });

  it('shows nothing without a score and no note without an average', () => {
    expect(cityPosition({ ...zone, score: null })).toBeNull();
    expect(cityPosition({ ...zone, city_avg: null })?.versusAverage).toBeNull();
  });
});
