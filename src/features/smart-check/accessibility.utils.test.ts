import { describe, expect, it } from 'vitest';
import { FREIDORF_REPORT_RESULT } from '@/test/factories/smart-check-report';
import {
  destinationRows,
  matchingRows,
  nearestStopsSummary,
  readableInk,
  reachScale,
  reachShareDisplay,
  reachShares,
  transitModeKey,
  unreachableRows,
} from './accessibility.utils';
import { accessibilitySectionSchema } from './sections/accessibility.schemas';

const section = accessibilitySectionSchema.parse(FREIDORF_REPORT_RESULT.accessibility);
if (section.status !== 'scored') throw new Error('The fixture has no scored accessibility');

describe('destinationRows', () => {
  const rows = destinationRows(section);

  it('lists every reachable destination, quickest first', () => {
    expect(rows).toHaveLength(section.destinations.length);
    expect(rows.map((row) => row.minutes)).toEqual(
      [...rows.map((row) => row.minutes)].sort((a, b) => a - b),
    );
  });

  it('shows a landmark at the address as 1 min on foot and by public transport', () => {
    const atTheDoor = destinationRows({
      ...section,
      destinations: section.destinations.map((destination) => ({
        ...destination,
        minutes: 0,
        walk: 0,
      })),
    });

    expect(atTheDoor).toHaveLength(section.destinations.length);
    expect(atTheDoor.every((row) => row.minutes === 1)).toBe(true);
    const walked = atTheDoor.find((row) => row.isWalkOnly);
    expect(walked?.legs).toEqual([{ kind: 'walk', minutes: 1 }]);
  });

  it('keeps a walk-only trip as a single leg', () => {
    const walked = rows.find((row) => row.isWalkOnly);
    expect(walked?.legs).toEqual([{ kind: 'walk', minutes: walked?.minutes }]);
  });

  it('gives two malls different colours', () => {
    const malls = rows.filter((row) => row.kind === 'mall');
    expect(new Set(malls.map((row) => row.swatch.token)).size).toBe(malls.length);
  });

  it('names the boarding stop that serves the line', () => {
    const riden = rows.find((row) => row.line !== null && row.boardingStop !== null);
    const stop = section.stops.find((item) => item.name === riden?.boardingStop);
    expect(stop?.routes).toContain(riden?.line?.ref);
  });

  it('shows a road route even when the same destination is not reachable without a car', () => {
    const withCar = accessibilitySectionSchema.parse({
      ...section,
      destinations: section.destinations.map((destination, index) =>
        index === 0
          ? {
              ...destination,
              minutes: null,
              car_route: { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' },
            }
          : destination,
      ),
    });

    expect(destinationRows(withCar, 'places', 'car')).toMatchObject([
      {
        id: section.destinations[0]?.id,
        minutes: 8,
        carDistanceM: 3500,
        line: null,
        boardingStop: null,
        legs: [],
        path: [
          {
            mode: 'car',
            coordinates: [
              [21.22, 45.75],
              [21.223, 45.751],
              [21.224, 45.753],
            ],
          },
        ],
        end: [21.224, 45.753],
      },
    ]);
    expect(destinationRows(withCar)).toHaveLength(section.destinations.length - 1);
    expect(destinationRows(section, 'places', 'car')).toEqual([]);
  });

  it.each([
    { seconds: 0, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' },
    { seconds: 480, meters: -1, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' },
    { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@' },
    { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@~' },
    { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@!?' },
  ])('omits malformed driving data without losing the transit trips (%j)', (carRoute) => {
    const parsed = accessibilitySectionSchema.parse({
      ...section,
      destinations: section.destinations.map((destination) => ({
        ...destination,
        car_route: carRoute,
      })),
    });

    expect(destinationRows(parsed, 'places', 'car')).toEqual([]);
    expect(destinationRows(parsed)).toEqual(rows);
  });
});

describe('unreachableRows', () => {
  const carRoute = { seconds: 1440, meters: 18000, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' };
  const withUnreachable = (maxMinutes: number | null) =>
    accessibilitySectionSchema.parse({
      ...section,
      max_minutes: maxMinutes,
      destinations: section.destinations.map((destination, index) =>
        index === 0 ? { ...destination, minutes: null, car_route: carRoute } : destination,
      ),
    });

  it('keeps a destination with no transit or walking time, with its car time and the limit', () => {
    expect(unreachableRows(withUnreachable(90))).toEqual([
      {
        id: section.destinations[0]?.id,
        kind: section.destinations[0]?.kind,
        label: section.destinations[0]?.label,
        tag: null,
        carMinutes: 24,
        maxMinutes: 90,
      },
    ]);
  });

  it('reads an older report without the limit', () => {
    expect(unreachableRows(withUnreachable(null))[0]?.maxMinutes).toBeNull();
  });

  it('leaves out destinations that have a time or no road route', () => {
    expect(unreachableRows(section)).toEqual([]);
  });
});

describe('nearestStopsSummary', () => {
  it('counts stops and distinct lines around the address', () => {
    expect(nearestStopsSummary(section)).toEqual({
      stops: section.stops.length,
      lines: new Set(section.stops.flatMap((stop) => stop.routes)).size,
      walkMinutes: Math.max(...section.stops.map((stop) => stop.walk_min)),
    });
  });
});

describe('reachShares', () => {
  it('reads the three bands from the snapshot', () => {
    expect(reachShares(section).map((share) => share.minutes)).toEqual([15, 30, 45]);
  });
});

describe('reachScale', () => {
  it.each([
    [80, 'all'],
    [70, 'twoThirds'],
    [50, 'half'],
    [36, 'third'],
    [12, 'tenth'],
    [0.4, 'around'],
  ] as const)('describes %d%% of the city', (sharePct, scale) => {
    expect(reachScale({ minutes: 15, sharePct, reached: 6 }, 170)).toBe(scale);
  });

  it('describes the area around the home when no neighbourhood is reached', () => {
    expect(reachScale({ minutes: 15, sharePct: 12, reached: 0 }, 170)).toBe('around');
  });
});

describe('reachShareDisplay', () => {
  it('never rounds a reached share down to zero', () => {
    expect(reachShareDisplay(0.42)).toEqual({ under: false, value: 0.4, fractionDigits: 1 });
    expect(reachShareDisplay(0.04)).toEqual({ under: true, value: 0.1, fractionDigits: 1 });
    expect(reachShareDisplay(0)).toEqual({ under: true, value: 1, fractionDigits: 0 });
  });
});

describe('readableInk', () => {
  it('uses dark ink on a light line colour and white on a dark one', () => {
    expect(readableInk('#F6C93E')).toBe('#2a2100');
    expect(readableInk('#0148A2')).toBe('#ffffff');
    expect(readableInk(null)).toBe('#ffffff');
  });
});

describe('destination groups', () => {
  const highSchools = destinationRows(section, 'highSchools');
  const faculties = destinationRows(section, 'faculties');

  it('lists the high schools and faculties of the report, quickest first', () => {
    expect(highSchools.length).toBeGreaterThan(0);
    expect(faculties.length).toBeGreaterThan(0);
    expect(highSchools.map((row) => row.minutes)).toEqual(
      [...highSchools.map((row) => row.minutes)].sort((a, b) => a - b),
    );
  });

  it('measures a walk-only trip along its path', () => {
    const walked = highSchools.find((row) => row.isWalkOnly);
    expect(walked?.walkDistanceM).toBeGreaterThan(0);
  });

  it('finds a row without diacritics, by name or university', () => {
    const tagged = faculties.find((row) => row.tag !== null);
    expect(matchingRows(faculties, 'mecanica', 'ro').map((row) => row.label.ro)).toEqual([
      'Mecanică',
    ]);
    expect(matchingRows(faculties, tagged?.tag ?? '', 'ro')).toContain(tagged);
    expect(matchingRows(highSchools, 'nimic de gasit', 'ro')).toEqual([]);
  });
});

describe('transitModeKey', () => {
  it.each([
    ['bus', 'bus'],
    ['trolleybus', 'trolleybus'],
    ['tram', 'tram'],
    ['subway', 'subway'],
    ['metro', 'subway'],
    ['rail', 'rail'],
    ['ferry', 'other'],
    ['', 'other'],
  ] as const)('maps %s to %s', (mode, key) => {
    expect(transitModeKey(mode)).toBe(key);
  });
});
