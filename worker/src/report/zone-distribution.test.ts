import { describe, expect, it } from 'vitest';
import { zoneStanding, isFlatDistribution, histogramWeightsSchema } from './zone-distribution.ts';

describe('zoneStanding', () => {
  const total = 10n ** 22n;
  const distribution = {
    histogram_unit: 'built_area_pct',
    histogram: Array.from({ length: 20 }, (_, i) => (i === 0 ? 99 : i === 17 ? 1 : 0)),
    percentile: 42,
  } as const;
  it.each([
    [-1n, null],
    [0n, 1],
    [1n, 1],
  ] as const)(
    'sums the address bin and higher bins at the exact threshold (%s)',
    (delta, expected) => {
      const tail = total / 100n + delta;
      const histogram_weights = Array.from({ length: 20 }, (_, i) =>
        String(i === 0 ? total - tail : i === 17 ? tail - 1n : i === 19 ? 1n : 0n),
      );
      const result = zoneStanding({ ...distribution, histogram_weights }, 89);
      expect(result.atLeast).toBe(expected);
      expect(result.belowPercent).toBe(42);
      expect(result.ownBin).toBe(17);
      expect(zoneStanding({ ...distribution, histogram_weights }, 100).atLeast).toBeNull();
    },
  );
  it('counts nonempty bins even for shares too small for tenths', () => {
    const histogram_weights = Array.from({ length: 20 }, (_, i) =>
      String(i === 0 ? total - 1n : i === 17 ? 1n : 0n),
    );
    const summary = {
      ...distribution,
      city_min: 0,
      city_max: 89,
      histogram: [100, 0],
      histogram_weights,
    };
    expect(isFlatDistribution(summary)).toBe(false);
    expect(isFlatDistribution({ ...summary, histogram_unit: 'cells' })).toBe(true);
    expect(histogramWeightsSchema.safeParse(histogram_weights).success).toBe(true);
    expect(histogramWeightsSchema.safeParse(histogram_weights.slice(1)).success).toBe(false);
    expect(histogramWeightsSchema.safeParse(histogram_weights.with(1, '-1')).success).toBe(false);
  });
});
