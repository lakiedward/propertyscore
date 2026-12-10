import { describe, expect, it } from 'vitest';
import {
  CORESSI_ADDRESS,
  FREIDORF_REPORT_RESULT,
  buildCoressiResult,
} from '@/test/factories/smart-check-report';
import {
  areasOf,
  framingBounds,
  isNearbyPark,
  isParkWalkEstimated,
  listedParks,
  nearbyPark,
  parkBadgePlacement,
  parkExtent,
  parkFocusBounds,
  parkWalkMinutes,
  parksSummary,
} from './green.utils';
import { parseReportResult } from './report.utils';

const section = parseReportResult(FREIDORF_REPORT_RESULT)?.sections.green;
if (!section) throw new Error('fixture has no green section');

const coressi = parseReportResult(buildCoressiResult())?.sections.green;
if (!coressi) throw new Error('fixture has no green section');
const [titeica] = coressi.parks;
if (!titeica) throw new Error('fixture has no green park');
const coressiPin: [number, number] = [CORESSI_ADDRESS.longitude, CORESSI_ADDRESS.latitude];

describe('parkExtent', () => {
  it('spans the real outline of Parcul Gheorghe Țițeica', () => {
    expect(parkExtent(coressi, titeica)).toEqual([
      [24.165006, 45.790931],
      [24.166194, 45.791685],
    ]);
  });

  it('falls back to the park point when it has no outline', () => {
    const muzeului = coressi.parks.find((park) => park.name?.includes('Muzeului'));
    if (!muzeului) throw new Error('fixture has no park without outline');
    expect(parkExtent(coressi, muzeului)).toEqual([muzeului.center, muzeului.center]);
  });
});

describe('parkFocusBounds', () => {
  it('frames a small park with room around it, including the address next to it', () => {
    const [[west, south], [east, north]] = parkFocusBounds(parkExtent(coressi, titeica));
    expect(west).toBeLessThan(coressiPin[0]);
    expect(east).toBeGreaterThan(24.166194);
    expect(south).toBeLessThan(45.790931);
    expect(north).toBeGreaterThan(45.791685);
    expect(east - west).toBeLessThan(0.003);
  });

  it('keeps a minimum frame around a park without outline', () => {
    const [[west], [east]] = parkFocusBounds([titeica.center, titeica.center]);
    expect(east - west).toBeCloseTo(0.0008);
  });
});

describe('parkBadgePlacement', () => {
  it('puts the badge on the edge away from the address', () => {
    const extent = parkExtent(coressi, titeica);
    expect(parkBadgePlacement(extent, coressiPin)).toEqual({
      position: [24.166194, (45.790931 + 45.791685) / 2],
      side: 'east',
    });
    expect(parkBadgePlacement(extent, [24.17, 45.7912])).toEqual({
      position: [24.165006, (45.790931 + 45.791685) / 2],
      side: 'west',
    });
  });
});

describe('isNearbyPark', () => {
  it('uses the threshold of the report', () => {
    expect(isNearbyPark(coressi, { walk_m: 300 })).toBe(true);
    expect(isNearbyPark(coressi, { walk_m: 301 })).toBe(false);
    expect(isNearbyPark({ ...coressi, thresholds: { small_full_m: 100 } }, { walk_m: 150 })).toBe(
      false,
    );
  });
});

describe('parkWalkMinutes', () => {
  it('walks 80 metres a minute and never returns less than one', () => {
    expect(parkWalkMinutes({ walk_m: 155 })).toBe(2);
    expect(parkWalkMinutes({ walk_m: 1535 })).toBe(19);
    expect(parkWalkMinutes({ walk_m: 10 })).toBe(1);
  });

  it('prefers actual routing time over an estimate from metres', () => {
    expect(parkWalkMinutes({ walk_m: 1200, walk_seconds: 240 })).toBe(4);
  });
});

describe('isParkWalkEstimated', () => {
  it('uses the chapter method for legacy reports with no routed time per park', () => {
    const park = section.parks[0];
    if (!park) throw new Error('fixture has no green park');
    const legacy = { ...section, parks: [park] };
    expect(isParkWalkEstimated(park, { ...legacy, distance_method: 'straight_line' })).toBe(true);
    expect(isParkWalkEstimated(park, { ...legacy, distance_method: 'pedestrian_routing' })).toBe(
      false,
    );
  });
});

describe('listedParks', () => {
  it('lists the parks of at least one hectare and any park within 300 m, nearest first', () => {
    const parks = listedParks(section);
    expect(parks.every((park) => park.area_ha >= 1 || park.walk_m <= 300)).toBe(true);
    expect(parks.map((park) => park.walk_m)).toEqual([155, 1535, 1917]);
  });

  it('lists the small park next to the address and leaves out the far small ones', () => {
    const coressi = parseReportResult(buildCoressiResult())?.sections.green;
    if (!coressi) throw new Error('fixture has no green section');
    expect(listedParks(coressi).map((park) => park.name)).toEqual([
      'Parcul Gheorghe Țițeica',
      'Parcul Tineretului',
      'Parcul Cetății / Promenada',
    ]);
  });

  it('falls back to every park when none is large or near', () => {
    const small = {
      ...section,
      parks: section.parks.filter((park) => park.area_ha < 1 && park.walk_m > 300),
    };
    expect(small.parks.length).toBeGreaterThan(0);
    expect(listedParks(small)).toHaveLength(small.parks.length);
  });

  it('shows at most nine parks', () => {
    const [park] = section.parks;
    if (!park) throw new Error('fixture has no green park');
    const many = Array.from({ length: 12 }, (_, index) => ({
      ...park,
      id: `park-${index}`,
      area_ha: 2,
      walk_m: 400 + index,
    }));
    expect(listedParks({ ...section, parks: many })).toHaveLength(9);
  });

  it('orders parks and takes the farthest by routed time when available', () => {
    const [, near, far] = listedParks(section);
    if (!near || !far) throw new Error('fixture has too few parks');
    const routedFar = { ...far, walk_seconds: 240 };
    const parks = listedParks({ ...section, parks: [near, routedFar] });
    expect(parks).toEqual([routedFar, near]);
    expect(parksSummary(parks).farthest).toBe(near);
  });
});

describe('nearbyPark', () => {
  it('finds the nearest park within 300 m on foot, whatever its size', () => {
    expect(nearbyPark(section)?.name).toBe('Piața Petőfi Sándor');
  });

  it('finds none when the nearest park is 301 m away', () => {
    const far = section.parks.map((park) => ({ ...park, walk_m: Math.max(park.walk_m, 301) }));
    expect(nearbyPark({ ...section, parks: far })).toBeUndefined();
  });

  it('follows the threshold of the report and falls back to 300 m', () => {
    expect(nearbyPark({ ...section, thresholds: { small_full_m: 100 } })).toBeUndefined();
    expect(nearbyPark({ ...section, thresholds: undefined })?.walk_m).toBe(155);
  });

  it('finds none without green data', () => {
    expect(nearbyPark(null)).toBeUndefined();
  });
});

describe('parksSummary', () => {
  it('finds the farthest and the biggest park and the total area', () => {
    const parks = listedParks(section);
    const summary = parksSummary(parks);
    expect(summary.farthest?.walk_m).toBe(1917);
    expect(summary.biggest?.area_ha).toBe(2.49);
    expect(summary.totalHa).toBeCloseTo(4.71);
  });

  it('has no park to point at when the list is empty', () => {
    expect(parksSummary([])).toEqual({ farthest: undefined, biggest: undefined, totalHa: 0 });
  });
});

describe('areasOf', () => {
  it('keeps only the polygons of the given parks', () => {
    const [park] = listedParks(section);
    expect(areasOf(section, park ? [park.id] : []).features).toHaveLength(1);
    expect(areasOf(section, []).features).toHaveLength(0);
  });
});

describe('framingBounds', () => {
  it('wraps every point with a margin', () => {
    const [[west, south], [east, north]] = framingBounds([
      [21.1, 45.7],
      [21.2, 45.8],
    ]);
    expect(west).toBeLessThan(21.1);
    expect(south).toBeLessThan(45.7);
    expect(east).toBeGreaterThan(21.2);
    expect(north).toBeGreaterThan(45.8);
  });

  it('includes the outlying polygon of a displayed multipart park, not an unlisted park', () => {
    const [park] = listedParks(section);
    if (!park) throw new Error('fixture has no listed park');
    const distant = [
      [21.3, 45.9],
      [21.4, 45.9],
      [21.4, 46],
      [21.3, 45.9],
    ];
    const unlisted = [
      [22.3, 46.9],
      [22.4, 46.9],
      [22.4, 47],
      [22.3, 46.9],
    ];
    const collection = areasOf(
      {
        ...section,
        areas: {
          ...section.areas,
          features: [
            ...section.areas.features,
            {
              type: 'Feature',
              properties: { id: park.id },
              geometry: { type: 'MultiPolygon', coordinates: [[distant]] },
            },
            {
              type: 'Feature',
              properties: { id: 'unlisted' },
              geometry: { type: 'Polygon', coordinates: [unlisted] },
            },
          ],
        },
      },
      [park.id],
    );

    const [, [east, north]] = framingBounds([park.center], collection);
    expect(east).toBeGreaterThan(21.4);
    expect(east).toBeLessThan(22.3);
    expect(north).toBeGreaterThan(46);
    expect(north).toBeLessThan(46.9);
  });
});
