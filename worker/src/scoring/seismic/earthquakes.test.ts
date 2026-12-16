import { describe, expect, it } from 'vitest';

import {
  buildEarthquakeReport,
  buildVranceaReport,
  mergeCatalogues,
  nearestLocality,
  parseEmscEvents,
  parseUsgsEvents,
  usgsPlace,
  type CatalogueEvent,
} from './earthquakes.ts';

const ADDRESS = { longitude: 21.18007, latitude: 45.72912 };

function usgsFeature(input: {
  mag: number | null;
  place: string | null;
  time: string;
  lon: number;
  lat: number;
  depth?: number;
  magType?: string;
  type?: string;
}) {
  return {
    properties: {
      mag: input.mag,
      magType: input.magType ?? 'mw',
      place: input.place,
      time: Date.parse(input.time),
      type: input.type ?? 'earthquake',
    },
    geometry: { coordinates: [input.lon, input.lat, input.depth ?? 10] },
  };
}

function emscFeature(input: {
  mag: number | null;
  time: string;
  lon: number;
  lat: number;
  depth?: number;
  evtype?: string;
}) {
  return {
    properties: {
      mag: input.mag,
      magtype: 'ML',
      depth: input.depth ?? 9,
      time: input.time,
      lat: input.lat,
      lon: input.lon,
      evtype: input.evtype ?? 'ke',
    },
  };
}

function event(overrides: Partial<CatalogueEvent>): CatalogueEvent {
  return {
    catalogue: 'usgs',
    time: '1991-07-12T10:42:21.000Z',
    magnitude: 5.6,
    magnitudeType: 'mw',
    depthKm: 10,
    longitude: 21.2,
    latitude: 45.6,
    place: null,
    ...overrides,
  };
}

describe('usgsPlace', () => {
  it('keeps the locality of a USGS place', () => {
    expect(usgsPlace('2 km S of Livezile, Romania')).toBe('Livezile');
    expect(usgsPlace('1 km NW of Plandište, Serbia')).toBe('Plandište');
  });

  it('drops names USGS lost the diacritics of and regions without a locality', () => {
    expect(usgsPlace('4 km S of Giulv?z, Romania')).toBeNull();
    expect(usgsPlace('Serbia-Romania border region')).toBeNull();
    expect(usgsPlace(null)).toBeNull();
  });

  it('writes the Romanian letters with a comma below', () => {
    expect(usgsPlace('3 km N of Boroşneu Mare, Romania')).toBe('Boroșneu Mare');
    expect(usgsPlace('5 km E of Ghelinţa, Romania')).toBe('Ghelința');
  });
});

describe('nearestLocality', () => {
  const places = (...names: [string, number][]) => ({
    geonames: {
      features: names.map(([name, distance]) => ({ properties: { name, distance } })),
    },
  });

  it('takes the nearest populated place', () => {
    expect(nearestLocality(places(['Nereju Mic', 9.3], ['Paltin', 7.7]), null)).toBe('Paltin');
  });

  it('restores the name USGS lost the diacritics of from the nearby places', () => {
    expect(nearestLocality(places(['Paltin', 7.7], ['Comandău', 14.4]), 'Comand?u')).toBe(
      'Comandău',
    );
    expect(nearestLocality(places(['Nistoreşti', 2.1], ['Valea Sarii', 4]), 'Nistore?ti')).toBe(
      'Nistorești',
    );
  });

  it('falls back to the nearest place when none matches and to null when none is near', () => {
    expect(nearestLocality(places(['Paltin', 7.7]), 'Comand?u')).toBe('Paltin');
    expect(nearestLocality(places(), null)).toBeNull();
  });
});

describe('parseUsgsEvents', () => {
  it('keeps earthquakes with a magnitude', () => {
    const events = parseUsgsEvents({
      features: [
        usgsFeature({
          mag: 5.6,
          place: '2 km S of Livezile, Romania',
          time: '1991-07-12T10:42:21Z',
          lon: 21.13,
          lat: 45.48,
        }),
        usgsFeature({
          mag: 3.9,
          place: null,
          time: '2001-01-01T00:00:00Z',
          lon: 21.1,
          lat: 45.7,
          type: 'quarry blast',
        }),
        usgsFeature({ mag: null, place: null, time: '2001-01-01T00:00:00Z', lon: 21.1, lat: 45.7 }),
      ],
    });
    expect(events).toEqual([
      {
        catalogue: 'usgs',
        time: '1991-07-12T10:42:21.000Z',
        magnitude: 5.6,
        magnitudeType: 'mw',
        depthKm: 10,
        longitude: 21.13,
        latitude: 45.48,
        place: 'Livezile',
      },
    ]);
  });
});

describe('parseEmscEvents', () => {
  it('keeps known earthquakes only, with their depth and magnitude type', () => {
    const events = parseEmscEvents({
      features: [
        emscFeature({ mag: 3.8, time: '2024-01-13T09:08:27.97Z', lon: 21.2947, lat: 45.4378 }),
        emscFeature({ mag: 3.6, time: '2024-02-01T09:00:00Z', lon: 21.2, lat: 45.5, evtype: 'qb' }),
        emscFeature({ mag: 3.5, time: '2000-12-31T10:00:00Z', lon: 26.1, lat: 44.4, evtype: 'se' }),
      ],
    });
    expect(events).toEqual([
      {
        catalogue: 'emsc',
        time: '2024-01-13T09:08:27.970Z',
        magnitude: 3.8,
        magnitudeType: 'ml',
        depthKm: 9,
        longitude: 21.2947,
        latitude: 45.4378,
        place: null,
      },
    ]);
  });
});

describe('mergeCatalogues', () => {
  it('drops a secondary event that matches a primary one in time and place', () => {
    const primary = [
      event({ time: '2023-06-06T17:26:52.000Z', magnitude: 4.7, longitude: 21.4, latitude: 46.06 }),
    ];
    const secondary = [
      event({
        catalogue: 'emsc',
        time: '2023-06-06T17:26:51.800Z',
        magnitude: 4.7,
        longitude: 21.52,
        latitude: 46.12,
      }),
      event({
        catalogue: 'emsc',
        time: '2024-01-13T09:08:27.970Z',
        magnitude: 3.8,
        longitude: 21.29,
        latitude: 45.44,
      }),
    ];
    const merged = mergeCatalogues(primary, secondary);
    expect(merged.map((item) => [item.catalogue, item.time])).toEqual([
      ['usgs', '2023-06-06T17:26:52.000Z'],
      ['emsc', '2024-01-13T09:08:27.970Z'],
    ]);
  });

  it('keeps two events minutes apart', () => {
    const merged = mergeCatalogues(
      [event({ time: '2023-05-22T17:46:42.000Z' })],
      [event({ catalogue: 'emsc', time: '2023-05-22T19:55:25.000Z' })],
    );
    expect(merged).toHaveLength(2);
  });
});

describe('buildEarthquakeReport', () => {
  it('writes the events within the radius with their distance and the sources used', () => {
    const report = buildEarthquakeReport({
      ...ADDRESS,
      usgs: [
        event({
          time: '1991-07-12T10:42:21.000Z',
          magnitude: 5.61,
          depthKm: 11.4,
          longitude: 21.131,
          latitude: 45.4806,
          place: 'Livezile',
        }),
        event({
          time: '1990-05-30T10:40:00.000Z',
          magnitude: 6.9,
          longitude: 26.6,
          latitude: 45.8,
        }),
      ],
      emsc: [
        event({
          catalogue: 'emsc',
          time: '2024-01-13T09:08:27.970Z',
          magnitude: 3.8,
          magnitudeType: 'ml',
          depthKm: null,
          longitude: 21.29474,
          latitude: 45.43781,
        }),
      ],
      retrievedOn: '2026-11-19',
    });
    expect(report).toEqual({
      catalogue: 'catalogul USGS și EMSC',
      since_year: 1900,
      radius_km: 60,
      min_magnitude: 3.5,
      retrieved_on: '2026-11-19',
      sources: [
        expect.objectContaining({ key: 'usgs', license: 'domeniu public' }),
        expect.objectContaining({ key: 'emsc', license: 'CC BY 4.0' }),
      ],
      events: [
        {
          date: '1991-07-12',
          magnitude: 5.6,
          magnitude_type: 'mw',
          depth_km: 11,
          distance_km: 28,
          place: 'Livezile',
          location: [21.131, 45.4806],
          catalogue: 'usgs',
        },
        {
          date: '2024-01-13',
          magnitude: 3.8,
          magnitude_type: 'ml',
          depth_km: null,
          distance_km: 34,
          place: null,
          location: [21.2947, 45.4378],
          catalogue: 'emsc',
        },
      ],
    });
  });

  it('names no source when no earthquake is near', () => {
    const report = buildEarthquakeReport({
      ...ADDRESS,
      usgs: [],
      emsc: [],
      retrievedOn: '2026-11-19',
    });
    expect(report.events).toEqual([]);
    expect(report.sources).toEqual([]);
    expect(report.since_year).toBe(1900);
  });
});

describe('parseUsgsEvents depth', () => {
  it('reads the focal depth and the magnitude type', () => {
    const [quake] = parseUsgsEvents({
      features: [
        usgsFeature({
          mag: 7.5,
          magType: 'Mwc',
          place: null,
          time: '1977-03-04T19:21:54Z',
          lon: 26.761,
          lat: 45.772,
          depth: 94,
        }),
      ],
    });
    expect(quake).toMatchObject({ depthKm: 94, magnitudeType: 'mwc' });
  });
});

describe('buildVranceaReport', () => {
  const BUCURESTI = { longitude: 26.1327, latitude: 44.4432 };
  const vrancea = (overrides: Partial<CatalogueEvent>) =>
    event({ longitude: 26.6, latitude: 45.7, depthKm: 120, ...overrides });
  const events = [
    vrancea({
      time: '1940-11-10T01:39:07.000Z',
      magnitude: 7.74,
      depthKm: 150,
      longitude: 26.426,
      latitude: 45.72,
      place: 'Comandău',
    }),
    vrancea({
      time: '1977-03-04T19:21:54.000Z',
      magnitude: 7.5,
      magnitudeType: 'mwc',
      depthKm: 94,
      longitude: 26.761,
      latitude: 45.772,
      place: 'Vrâncioaia',
    }),
    vrancea({
      time: '1986-08-30T21:28:37.000Z',
      magnitude: 7.2,
      place: 'Ca?oca',
      depthKm: 132.3,
      longitude: 26.316,
      latitude: 45.547,
    }),
    vrancea({ time: '1990-05-30T10:40:06.000Z', magnitude: 7, depthKm: 89.3 }),
    vrancea({ time: '1990-05-31T00:17:48.000Z', magnitude: 6.3, depthKm: 88 }),
    vrancea({ time: '1945-09-07T15:48:26.000Z', magnitude: 6.7, depthKm: 86 }),
    vrancea({ time: '1934-03-29T20:06:52.000Z', magnitude: 6.7, depthKm: 105 }),
    vrancea({
      time: '2026-11-18T03:12:00.000Z',
      magnitude: 5.3,
      magnitudeType: 'mww',
      depthKm: 126.688,
      longitude: 26.4608,
      latitude: 45.693,
    }),
    vrancea({ time: '2020-01-01T00:00:00.000Z', magnitude: 5.5, depthKm: 30 }),
    vrancea({ time: '2021-01-01T00:00:00.000Z', magnitude: 4.8 }),
    vrancea({ time: '2019-01-01T00:00:00.000Z', magnitude: 6.1, longitude: 24.5, latitude: 45.7 }),
  ];

  it('lists the strongest deep Vrancea earthquakes, the latest and the distance to the address', () => {
    const report = buildVranceaReport({ ...BUCURESTI, events, retrievedOn: '2026-12-16' });
    expect(report).toMatchObject({
      since_year: 1900,
      min_magnitude: 5,
      min_depth_km: 60,
      count: 8,
      retrieved_on: '2026-12-16',
    });
    expect(report?.source.key).toBe('usgs');
    expect(report?.distance_km).toBeGreaterThan(140);
    expect(report?.distance_km).toBeLessThan(160);
    expect(report?.strongest).toEqual({
      date: '1940-11-10',
      magnitude: 7.7,
      place: 'Comandău',
      magnitude_type: 'mw',
      depth_km: 150,
      distance_km: 144,
      location: [26.426, 45.72],
    });
    expect(report?.events.map((item) => item.date)).toEqual([
      '1934-03-29',
      '1940-11-10',
      '1945-09-07',
      '1977-03-04',
      '1986-08-30',
      '1990-05-30',
      '1990-05-31',
      '2026-11-18',
    ]);
    expect(report?.events[3]).toMatchObject({
      place: 'Vrâncioaia',
      magnitude_type: 'mwc',
      depth_km: 94,
      distance_km: 156,
    });
    expect(report?.events[4]?.place).toBeNull();
    expect(report?.latest).toMatchObject({
      date: '2026-11-18',
      magnitude: 5.3,
      depth_km: 127,
      distance_km: 141,
    });
  });

  it('writes nothing when no event qualifies', () => {
    expect(
      buildVranceaReport({
        ...BUCURESTI,
        events: [vrancea({ magnitude: 4.9 }), vrancea({ depthKm: 20 }), vrancea({ depthKm: null })],
        retrievedOn: '2026-12-16',
      }),
    ).toBeNull();
  });
});
