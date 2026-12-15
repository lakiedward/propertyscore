import { describe, expect, it } from 'vitest';
import { FREIDORF_REPORT_RESULT } from '@/test/factories/smart-check-report';
import { heatRaster } from './safety-heat';
import { parseReportResult } from './report.utils';
import { safetyElementOverlays } from './safety-map-layers';
import {
  chipOfType,
  helpRows,
  nearestElement,
  safetyBreakdown,
  walkMinutes,
  type SafetyBreakdown,
  type SafetyRow,
} from './safety.utils';

const result = parseReportResult(FREIDORF_REPORT_RESULT);
const safety = result?.sections.safety;

const NIGHT_STEPS = [
  { key: 'start', points: 50 },
  { key: 'night_offset', points: -3 },
  { key: 'shop', points: 2 },
  { key: 'park', points: -6 },
  { key: 'isolated_passage', points: -2 },
  { key: 'far_types', points: -1 },
];

function freidorfV2(scores: Record<string, number> = {}, nightSteps?: typeof NIGHT_STEPS) {
  const raw = FREIDORF_REPORT_RESULT.safety as { address: { night: object } };
  const address = nightSteps
    ? { ...raw.address, night: { ...raw.address.night, waterfall: nightSteps } }
    : raw.address;
  const parsed = parseReportResult({
    ...FREIDORF_REPORT_RESULT,
    safety: {
      ...raw,
      address,
      schema_version: 2,
      address_day: 58,
      address_night: 44,
      ...scores,
    },
  })?.sections.safety;
  if (!parsed) throw new Error('v2 safety does not parse');
  return parsed;
}

function signed(rows: readonly SafetyRow[]) {
  return rows.map((row) => [row.type, row.points]);
}

function totals(breakdown: SafetyBreakdown) {
  const { start, up, down, kept, adjustment, score } = breakdown;
  return [start, up, down, kept, adjustment, score];
}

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

  it('shows the stored v2 steps of the night, not each contribution rounded on its own', () => {
    const night = safetyBreakdown(freidorfV2(), 'night');
    expect(signed(night.lowers)).toEqual([
      ['park', -6],
      ['isolated_passage', -2],
    ]);
    expect(signed(night.raises)).toEqual([['shop', 2]]);
    expect(night.lowers[0]).toMatchObject({ count: 1, nearestM: 109, isStep: false });
    expect(totals(night)).toEqual([50, 2, 8, 0, 0, 44]);
  });

  it('keeps the unsmoothed v2 day in the bar and leaves the smoothing to the adjustment', () => {
    const day = safetyBreakdown(freidorfV2(), 'day');
    expect(signed(day.raises)).toEqual([['shop', 9]]);
    expect(signed(day.lowers)).toEqual([
      ['isolated_passage', -2],
      ['park', -1],
    ]);
    expect(totals(day)).toEqual([50, 9, 3, 6, 2, 58]);
  });

  it('lists the formula steps of a v2 waterfall as rows of their own', () => {
    const night = safetyBreakdown(freidorfV2({ address_night: 40 }, NIGHT_STEPS), 'night');
    expect(signed(night.lowers)).toEqual([
      ['park', -6],
      ['night_offset', -3],
      ['isolated_passage', -2],
      ['far_types', -1],
    ]);
    expect(night.lowers.filter((row) => row.isStep).map((row) => row.type)).toEqual([
      'night_offset',
      'far_types',
    ]);
    expect(night.hasFarStep).toBe(true);
    expect(totals(night)).toEqual([50, 2, 12, 0, 0, 40]);
  });

  it('ends a v5 breakdown on the national scale after the neighbourhood adjustment', () => {
    const raw = FREIDORF_REPORT_RESULT.safety as Record<string, unknown>;
    const parsed = parseReportResult({
      ...FREIDORF_REPORT_RESULT,
      safety: {
        ...raw,
        schema_version: 2,
        address_day: 81,
        address_night: 44,
        scale_adjustment: { day: 23, night: 0 },
      },
    })?.sections.safety;
    if (!parsed) throw new Error('v5 safety does not parse');
    const day = safetyBreakdown(parsed, 'day');
    expect(totals(day)).toEqual([50, 9, 3, 31, 2, 81]);
    expect(day.scale).toBe(23);
    expect(day.start + day.up - day.down + (day.adjustment ?? 0) + (day.scale ?? 0)).toBe(81);
    expect(safetyBreakdown(freidorfV2(), 'day').scale).toBeNull();
  });

  it('ends the v5 bar on the displayed score and keeps it within 100', () => {
    const raw = FREIDORF_REPORT_RESULT.safety as Record<string, unknown>;
    const parsed = parseReportResult({
      ...FREIDORF_REPORT_RESULT,
      safety: {
        ...raw,
        schema_version: 2,
        address_day: 100,
        address_night: 44,
        scale_adjustment: { day: 42, night: 0 },
      },
    })?.sections.safety;
    if (!parsed) throw new Error('v5 safety does not parse');
    const day = safetyBreakdown(parsed, 'day');
    expect(day.start + day.kept).toBe(100);
    expect(day.lost).toBe(0);
    expect(day.down).toBe(3);
    const unscaled = safetyBreakdown(freidorfV2(), 'day');
    expect([unscaled.kept, unscaled.lost]).toEqual([6, 3]);
  });

  it('leaves out the national scale step when it adds nothing', () => {
    const raw = FREIDORF_REPORT_RESULT.safety as Record<string, unknown>;
    const parsed = parseReportResult({
      ...FREIDORF_REPORT_RESULT,
      safety: {
        ...raw,
        schema_version: 2,
        address_day: 81,
        address_night: 44,
        scale_adjustment: { day: 23, night: 0 },
      },
    })?.sections.safety;
    if (!parsed) throw new Error('v5 safety does not parse');
    const night = safetyBreakdown(parsed, 'night');
    expect(night.scale).toBeNull();
    expect(night.start + night.up - night.down + (night.adjustment ?? 0)).toBe(44);
  });

  it('keeps the v1 rows as each contribution rounded', () => {
    if (!safety) throw new Error('fixture has no safety section');
    const night = safetyBreakdown(safety, 'night');
    expect(signed(night.lowers)).toEqual([
      ['park', -5],
      ['isolated_passage', -2],
    ]);
    expect(night.hasFarStep).toBe(false);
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

  it('adds the walking detour like the PDF', () => {
    expect(walkMinutes(320)).toBe(5);
    expect(walkMinutes(1300)).toBe(21);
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
