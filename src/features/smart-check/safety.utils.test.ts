import { describe, expect, it } from 'vitest';
import { FREIDORF_REPORT_RESULT } from '@/test/factories/smart-check-report';
import { heatRaster } from './safety-heat';
import { parseReportResult } from './report.utils';
import { safetyElementOverlays } from './safety-map-layers';
import { chipOfType, helpRows, nearestElement, safetyBreakdown, walkMinutes } from './safety.utils';

const result = parseReportResult(FREIDORF_REPORT_RESULT);
const safety = result?.sections.safety;

describe('safetyBreakdown', () => {
  it('splits the contributions of a moment into raises and lowers that add up to the score', () => {
    if (!safety) throw new Error('fixture has no safety section');
    const day = safetyBreakdown(safety, 'day');
    expect(day.raises.every((row) => row.points > 0)).toBe(true);
    expect(day.lowers.every((row) => row.points < 0)).toBe(true);
    expect(day.start + day.up - day.down).toBe(day.score);
    expect(day.adjustment).toBeNull();
  });

  it.each([
    ['day', 59, 3],
    ['night', 44, 0],
    ['night', 40, -4],
  ] as const)(
    'ends a v2 %s breakdown on the smoothed score %i through an adjustment of %i',
    (when, smoothed, adjustment) => {
      const raw = FREIDORF_REPORT_RESULT.safety as Record<string, unknown>;
      const parsed = parseReportResult({
        ...FREIDORF_REPORT_RESULT,
        safety: {
          ...raw,
          schema_version: 2,
          address_day: when === 'day' ? smoothed : 56,
          address_night: when === 'night' ? smoothed : 46,
        },
      })?.sections.safety;
      if (!parsed) throw new Error('v2 safety does not parse');
      const breakdown = safetyBreakdown(parsed, when);
      expect(breakdown.score).toBe(smoothed);
      expect(breakdown.adjustment).toBe(adjustment);
      expect(breakdown.start + breakdown.up - breakdown.down + (breakdown.adjustment ?? 0)).toBe(
        breakdown.score,
      );
    },
  );

  it('adds up the stored v2 steps of the night like the PDF, apart from rounding each contribution', () => {
    const raw = FREIDORF_REPORT_RESULT.safety as Record<string, unknown>;
    const v1 = parseReportResult(FREIDORF_REPORT_RESULT)?.sections.safety;
    const v2 = parseReportResult({
      ...FREIDORF_REPORT_RESULT,
      safety: { ...raw, schema_version: 2, address_day: 56, address_night: 44 },
    })?.sections.safety;
    if (!v1 || !v2) throw new Error('safety does not parse');

    const night = safetyBreakdown(v2, 'night');
    expect([night.start, night.up, night.down, night.score]).toEqual([50, 2, 8, 44]);
    expect(night.adjustment).toBe(0);
    expect(night.lowers).toEqual(safetyBreakdown(v1, 'night').lowers);
    expect(night.raises).toEqual(safetyBreakdown(v1, 'night').raises);
  });
});

describe('helpRows', () => {
  it('lists the nearest landmarks and the medical layers', () => {
    if (!result) throw new Error('fixture does not parse');
    const keys = helpRows(result).map((row) => row.key);
    expect(keys).toContain('nonstop');
    expect(keys).toContain('h4');
  });
});

describe('walkMinutes', () => {
  it('never returns less than one minute', () => {
    expect(walkMinutes(4)).toBe(1);
    expect(walkMinutes(370)).toBe(6);
  });
});

describe('heatRaster', () => {
  it('colours the pixels around the cells and leaves the rest transparent', () => {
    if (!safety?.heat || !result) throw new Error('fixture has no heat');
    const raster = heatRaster(safety.heat, [21.18007, 45.72912], 'day');
    expect(raster.rgba).toHaveLength(raster.width * raster.height * 4);
    expect(raster.rgba.some((value, index) => index % 4 === 3 && value > 0)).toBe(true);
  });
});

const elements = {
  reach_m: { shop: 120, park: 200 },
  points: {
    shop: [
      [21.181, 45.7291],
      [21.1802, 45.7292],
    ] as [number, number][],
    police: [[21.19, 45.73]] as [number, number][],
  },
  lines: {},
  areas: {
    park_lit: [
      [
        [
          [21.17, 45.72],
          [21.171, 45.72],
          [21.171, 45.721],
          [21.17, 45.72],
        ],
      ],
    ] as [number, number][][][],
  },
};

describe('nearestElement', () => {
  it('takes the nearest point of the chip from the map elements', () => {
    const nearest = nearestElement({ landmarks: [], elements }, 'shop', [21.18007, 45.72912]);
    expect(nearest?.position).toEqual([21.1802, 45.7292]);
    expect(nearest?.distanceM).toBeGreaterThan(5);
    expect(nearest?.distanceM).toBeLessThan(20);
  });

  it('prefers the landmark, whose distance may be walked', () => {
    const nearest = nearestElement(
      {
        landmarks: [
          { id: 'p', type: 'police', name: null, location: [21.19, 45.73], distance_m: 1500 },
        ],
        elements,
      },
      'police',
      [21.18007, 45.72912],
    );
    expect(nearest).toEqual({ position: [21.19, 45.73], distanceM: 1500 });
  });

  it('groups lit parks under the park chip', () => {
    expect(chipOfType('park_lit')).toBe('park');
    expect(nearestElement({ landmarks: [], elements }, 'park', [21.17, 45.72])?.distanceM).toBe(0);
  });
});

describe('safetyElementOverlays', () => {
  it('dims every layer but the focused one and hides the chips that are off', () => {
    const overlays = safetyElementOverlays(elements, {
      when: 'day',
      hiddenChips: new Set(['park']),
      focusedChip: 'shop',
    });
    const shops = overlays.find((overlay) => overlay.id.startsWith('safety-shop-points'));
    const parks = overlays.find((overlay) => overlay.id.startsWith('safety-park-lit'));
    expect(shops?.kind === 'circle' && shops.opacity).toBe(1);
    expect(parks?.isVisible).toBe(false);
    expect(parks?.kind === 'fill' && parks.outlineOpacity).toBe(0.1);
  });
});
