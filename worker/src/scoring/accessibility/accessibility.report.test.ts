import { describe, expect, it, vi } from 'vitest';

import type { Sql } from '../../db/sql.ts';
import { createLogger } from '../../lib/logger.ts';
import type { ValhallaClient } from '../../routing/valhalla.ts';
import { accessibilityReportSection, accessibilitySection } from './accessibility.report.ts';

const routeFromTestAddress = { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' };

function withoutTransit() {
  const sql = vi.fn((parts: TemplateStringsArray, ...values: unknown[]) => {
    const query = parts.join(' ');
    if (query.includes('from private.cell_scores')) {
      return [{ score: null, inputs: { reason: 'no_transit_data' }, city_id: 'test-city' }];
    }
    if (query.includes('from public.cities')) {
      expect(query).toContain('d.is_active');
      expect(values).toEqual(['test-city']);
      return query;
    }
    if (query.includes('from private.key_destinations')) {
      return [
        {
          id: 'test-station',
          kind: 'station',
          label_ro: 'Gară de test',
          label_en: 'Test station',
          longitude: 21.224,
          latitude: 45.753,
        },
      ];
    }
    throw new Error(`Unexpected test query: ${query}`);
  });
  const route = vi.fn<ValhallaClient['route']>();
  const router: ValhallaClient = {
    route,
    matrix: vi.fn<ValhallaClient['matrix']>(),
    isochrones: vi.fn<ValhallaClient['isochrones']>(),
    tilesetDate: vi.fn<ValhallaClient['tilesetDate']>(),
  };
  return {
    route,
    context: {
      sql: sql as unknown as Sql,
      snapshotId: 'test-snapshot',
      cellId: 'test-cell',
      citySlug: 'test-city',
      latitude: 45.75,
      longitude: 21.22,
      params: {},
      logger: createLogger('error'),
      router,
    },
  };
}

describe('accessibilitySection', () => {
  it('builds driving routes from the address without a transit score or transit row', async () => {
    const { context, route } = withoutTransit();
    route.mockResolvedValueOnce(routeFromTestAddress);

    const section = await accessibilityReportSection.build(context);
    expect(route).toHaveBeenCalledExactlyOnceWith({
      origin: { lng: 21.22, lat: 45.75 },
      destination: { lng: 21.224, lat: 45.753 },
      costing: 'auto',
      signal: expect.any(AbortSignal) as AbortSignal,
    });
    expect(section).toMatchObject({
      status: 'car_only',
      destinations: [{ car_route: routeFromTestAddress, minutes: null, route: null, path: [] }],
    });
    expect(section).not.toHaveProperty('components');
    expect(section).not.toHaveProperty('stops');
    expect(section).not.toHaveProperty('data_quality');
  });

  it('keeps the no-data state when driving also has no route', async () => {
    const { context, route } = withoutTransit();
    route.mockResolvedValueOnce(null);
    await expect(accessibilityReportSection.build(context)).resolves.toEqual({
      schema_version: 1,
      status: 'no_data',
    });
  });

  it('names the stops, the lines and the key destinations of the cell', () => {
    const section = accessibilitySection({
      inputs: {
        s_access: 0.8,
        s_travel: 0.6,
        s_coverage: 0.5,
        directions: 3,
        weights: { access: 40, travel: 45, coverage: 15 },
        data_quality: 'gtfs',
        reference_date: '2026-10-28',
      },
      transit: {
        stops: [
          { stop_key: 'a', walk_min: 3.2, walk_m: 240 },
          { stop_key: 'missing', walk_min: 5, walk_m: 380 },
        ],
        destinations: [
          {
            destination_id: 'd1',
            kind: 'center',
            minutes: 12,
            by_walking: false,
            walk: 5,
            wait: 3,
            ride: 4,
            transfers: 0,
            route_key: 'r1',
          },
        ],
      },
      stops: [
        { stop_key: 'a', name: 'Piața Mărăști', modes: ['tram'], longitude: 21.2, latitude: 45.7 },
      ],
      routes: [
        {
          route_key: 'r1',
          ref: '1',
          mode: 'tram',
          long_name: null,
          colour: '#C0392B',
          text_colour: null,
          stop_keys: ['a'],
          peak_per_hour: 7.96,
        },
      ],
      destinations: [
        {
          id: 'd1',
          kind: 'center',
          label_ro: 'Centru',
          label_en: 'Centre',
          longitude: 21.22,
          latitude: 45.75,
        },
      ],
      maxMinutes: 90,
    });

    expect(section).toMatchObject({
      status: 'scored',
      max_minutes: 90,
      stops: [{ id: 'a', name: 'Piața Mărăști', routes: ['1'] }],
      routes: [{ ref: '1', peak_per_hour: 8 }],
      destinations: [{ id: 'd1', label: { ro: 'Centru', en: 'Centre' }, route: { ref: '1' } }],
    });
  });

  describe('key destination timed from the address', () => {
    const keyDestination = (minutes: number | null, byWalking: boolean) => ({
      destination_id: 'gara',
      kind: 'station',
      minutes,
      by_walking: byWalking,
      walk: minutes,
      wait: null,
      ride: null,
      transfers: null,
      route_key: null,
    });
    const build = (
      cell: ReturnType<typeof keyDestination>,
      timings: Map<string, { transitMinutes: number | null; walkMinutes: number | null }>,
    ) =>
      accessibilitySection({
        inputs: {
          s_access: 0.8,
          s_travel: 0.6,
          s_coverage: 0.5,
          directions: 3,
          weights: { access: 40, travel: 45, coverage: 15 },
          data_quality: 'gtfs',
          reference_date: '2026-11-03',
        },
        transit: { stops: [], destinations: [cell] },
        stops: [],
        routes: [],
        destinations: [
          {
            id: 'gara',
            kind: 'station',
            label_ro: 'Gara',
            label_en: 'Station',
            longitude: 21.2,
            latitude: 45.75,
          },
        ],
        addressTimings: timings,
        addressTrips: new Map([
          [
            'gara',
            { walkMinutes: 6.7, waitMinutes: 5.1, rideMinutes: 10.6, transfers: 0, routeId: 'r18' },
          ],
        ]),
      });

    it('replaces the cell walking time with the quicker trip timed from the address', () => {
      const section = build(
        keyDestination(56, true),
        new Map([['gara', { transitMinutes: 22.4, walkMinutes: 56 }]]),
      );
      expect(section.destinations).toMatchObject([
        { id: 'gara', minutes: 22, by_walking: false, walk: 7, wait: 5, ride: 11, transfers: 0 },
      ]);
    });

    it('keeps walking when the address walk is the quickest', () => {
      const section = build(
        keyDestination(30, false),
        new Map([['gara', { transitMinutes: 40, walkMinutes: 12.4 }]]),
      );
      expect(section.destinations).toMatchObject([
        { id: 'gara', minutes: 12, by_walking: true, walk: 12, wait: null, ride: null },
      ]);
    });

    it('times a destination the cell had no time for', () => {
      const section = build(
        keyDestination(null, false),
        new Map([['gara', { transitMinutes: 48, walkMinutes: null }]]),
      );
      expect(section.destinations).toMatchObject([
        { id: 'gara', minutes: 48, by_walking: false, ride: 11 },
      ]);
    });

    it('falls back to the cell when the address gave no time', () => {
      const section = build(keyDestination(56, true), new Map());
      expect(section.destinations).toMatchObject([
        { id: 'gara', minutes: 56, by_walking: true, walk: 56 },
      ]);
    });
  });

  it('takes the walk, wait, ride and line from the trip planned at the address', () => {
    const destination = (id: string, minutes: number | null) => ({
      destination_id: id,
      kind: 'station',
      minutes,
      by_walking: false,
      walk: null,
      wait: null,
      ride: null,
      transfers: null,
      route_key: null,
    });
    const label = (id: string) => ({
      id,
      kind: 'station',
      label_ro: id,
      label_en: id,
      longitude: 21.2,
      latitude: 45.75,
    });
    const section = accessibilitySection({
      inputs: {
        s_access: 0.8,
        s_travel: 0.6,
        s_coverage: 0.5,
        directions: 3,
        weights: { access: 40, travel: 45, coverage: 15 },
        data_quality: 'osm_only',
        reference_date: '2026-11-03',
      },
      transit: { stops: [], destinations: [destination('gara', 13), destination('far', null)] },
      stops: [],
      routes: [],
      destinations: [label('gara'), label('far')],
      carRoutes: new Map([
        ['far', { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' }],
      ]),
      addressTrips: new Map([
        [
          'gara',
          { walkMinutes: 6.7, waitMinutes: 1.1, rideMinutes: 3.7, transfers: 0, routeId: 'r18' },
        ],
        ['far', { walkMinutes: 60, waitMinutes: 3, rideMinutes: 27, transfers: 1, routeId: 'r35' }],
      ]),
      tripRoutes: [
        {
          route_key: 'osm:r18',
          ref: '18',
          mode: 'trolleybus',
          long_name: null,
          colour: null,
          text_colour: null,
          stop_keys: [],
          peak_per_hour: null,
        },
      ],
      routeKeyOf: (routeId) => (routeId === 'r18' ? 'osm:r18' : null),
    });

    expect(section.destinations).toMatchObject([
      { id: 'gara', walk: 7, wait: 1, ride: 4, transfers: 0, route: { ref: '18' } },
      {
        id: 'far',
        minutes: null,
        walk: null,
        wait: null,
        ride: null,
        route: null,
        car_route: { seconds: 480, meters: 3500 },
      },
    ]);
  });

  it('lists the high schools and faculties by time, walking where it is faster', () => {
    const section = accessibilitySection({
      inputs: {
        s_access: 0.8,
        s_travel: 0.6,
        s_coverage: 0.5,
        directions: 3,
        weights: { access: 40, travel: 45, coverage: 15 },
        data_quality: 'gtfs',
        reference_date: '2026-11-03',
      },
      transit: { stops: [], destinations: [] },
      stops: [],
      routes: [],
      destinations: [],
      education: [
        {
          id: 'high_school:a1',
          kind: 'high_school',
          name: 'Liceul Far',
          group: null,
          lng: 21.3,
          lat: 45.8,
        },
        {
          id: 'high_school:a2',
          kind: 'high_school',
          name: 'Colegiul Near',
          group: null,
          lng: 21.2,
          lat: 45.75,
        },
        {
          id: 'high_school:a3',
          kind: 'high_school',
          name: 'Liceul Unreached',
          group: null,
          lng: 22,
          lat: 46,
        },
        {
          id: 'faculty:n4',
          kind: 'faculty',
          name: 'Mecanică',
          group: 'UPT',
          lng: 21.23,
          lat: 45.74,
        },
      ],
      addressTimings: new Map([
        ['high_school:a1', { transitMinutes: 24.4, walkMinutes: 51 }],
        ['high_school:a2', { transitMinutes: 12, walkMinutes: 9.6 }],
        ['high_school:a3', { transitMinutes: null, walkMinutes: null }],
        ['faculty:n4', { transitMinutes: 18, walkMinutes: 30 }],
      ]),
      carRoutes: new Map([
        ['high_school:a3', { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' }],
      ]),
      addressTrips: new Map([
        [
          'high_school:a1',
          {
            walkMinutes: 8.2,
            waitMinutes: 4,
            rideMinutes: 12.2,
            transfers: 0,
            routeId: 'r4',
            legs: [
              {
                mode: 'walk' as const,
                routeId: null,
                coordinates: [
                  [21.2, 45.75],
                  [21.21, 45.76],
                ],
              },
              {
                mode: 'transit' as const,
                routeId: 'r4',
                coordinates: [
                  [21.21, 45.76],
                  [21.3, 45.8],
                ],
              },
            ],
          },
        ],
        [
          'high_school:a2',
          {
            walkMinutes: 3,
            waitMinutes: 4,
            rideMinutes: 5,
            transfers: 0,
            routeId: 'r4',
            walkLegs: [
              {
                mode: 'walk' as const,
                routeId: null,
                coordinates: [
                  [21.2, 45.75],
                  [21.2, 45.76],
                ],
              },
            ],
          },
        ],
      ]),
      tripRoutes: [
        {
          route_key: 'gtfs:4',
          ref: '4',
          mode: 'tram',
          long_name: null,
          colour: '#E3A900',
          text_colour: null,
          stop_keys: [],
          peak_per_hour: null,
        },
      ],
      routeKeyOf: (routeId) => (routeId === 'r4' ? 'gtfs:4' : null),
    });

    expect(section.destination_groups).toMatchObject({
      high_schools: [
        {
          id: 'high_school:a2',
          minutes: 10,
          by_walking: true,
          walk: 10,
          wait: null,
          route: null,
          path: [{ mode: 'walk' }],
        },
        {
          id: 'high_school:a1',
          kind: 'high_school',
          label: { ro: 'Liceul Far', en: 'Liceul Far' },
          minutes: 24,
          by_walking: false,
          walk: 8,
          wait: 4,
          ride: 12,
          route: { ref: '4', colour: '#E3A900' },
          path: [{ mode: 'walk' }, { mode: 'transit', route: { ref: '4' } }],
        },
        {
          id: 'high_school:a3',
          minutes: null,
          path: [],
          car_route: { seconds: 480, meters: 3500 },
        },
      ],
      faculties: [
        { id: 'faculty:n4', group: 'UPT', minutes: 18, by_walking: false, walk: null, path: [] },
      ],
    });
  });
});
