import { afterEach, describe, expect, it, vi } from 'vitest';

import type { LogFields, Logger } from '../../lib/logger.ts';
import { createEarthquakeCatalog } from './earthquake-catalog.ts';

const QUERY = { longitude: 21.18007, latitude: 45.72912 };
const MINUTE_MS = 60_000;

function urlOf(input: Parameters<typeof fetch>[0]): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
}

function hang(init: RequestInit | undefined): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      reject(new Error('aborted'));
    });
  });
}

function warnings(): { logger: Logger; lines: unknown[] } {
  const lines: unknown[] = [];
  const write = (message: string, fields?: LogFields): void => {
    lines.push([message, fields]);
  };
  const ignore = (): void => undefined;
  return { logger: { debug: ignore, info: ignore, warn: write, error: ignore }, lines };
}

function emscEvents(count: number): unknown {
  return {
    features: Array.from({ length: count }, (_, index) => ({
      properties: {
        mag: 3.6 + index / 10,
        time: `2024-01-${String(10 + index)}T09:08:27Z`,
        lat: 45.4 + index / 100,
        lon: 21.3,
        evtype: 'ke',
      },
    })),
  };
}

function vranceaEvents(): unknown {
  return {
    features: [
      {
        properties: {
          mag: 7.74,
          magType: 'mw',
          place: '13 km ESE of Comand?u, Romania',
          time: Date.parse('1940-11-10T01:39:07Z'),
          type: 'earthquake',
        },
        geometry: { coordinates: [26.426, 45.72, 150] },
      },
    ],
  };
}

function answerAfter(ms: number, body: unknown, init: RequestInit | undefined): Promise<Response> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      resolve(jsonResponse(body));
    }, ms);
    init?.signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('aborted'));
    });
  });
}

const VRANCEA_MAGNITUDES = [7.7, 6.0, 7.4, 5.5, 6.9, 5.2, 5.0];

function damagedVranceaEvents(): unknown {
  return {
    features: VRANCEA_MAGNITUDES.map((mag, index) => ({
      properties: {
        mag,
        place: '13 km ESE of Comand?u, Romania',
        time: Date.parse(`${String(1940 + index * 10)}-11-10T01:39:07Z`),
        type: 'earthquake',
      },
      geometry: { coordinates: [26.4 + index / 100, 45.72, 150] },
    })),
  };
}

const COMANDAU = {
  geonames: { features: [{ properties: { name: 'Comandău', distance: 14.4 } }] },
};

afterEach(() => {
  vi.useRealTimers();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('createEarthquakeCatalog', () => {
  it('asks both catalogues around the address and parses their events', async () => {
    const urls: string[] = [];
    const catalog = createEarthquakeCatalog({
      fetch: (input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        urls.push(url);
        if (url.includes('usgs.gov')) {
          return Promise.resolve(
            jsonResponse({
              features: [
                {
                  properties: {
                    mag: 5.5,
                    place: '1 km SW of Ciacova, Romania',
                    time: 691656580000,
                    type: 'earthquake',
                  },
                  geometry: { coordinates: [21.12, 45.5, 10] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 204 }));
      },
    });
    const result = await catalog.near(QUERY);
    expect(result.usgs).toHaveLength(1);
    expect(result.usgs[0]?.place).toBe('Ciacova');
    expect(result.emsc).toEqual([]);
    const usgs = new URL(urls.find((url) => url.includes('usgs.gov')) ?? '');
    expect(usgs.searchParams.get('maxradiuskm')).toBe('65');
    expect(usgs.searchParams.get('minmagnitude')).toBe('3.5');
    const emsc = new URL(urls.find((url) => url.includes('seismicportal.eu')) ?? '');
    expect(emsc.searchParams.get('lat')).toBe('45.729');
    expect(usgs.searchParams.get('longitude')).toBe('21.180');
    expect(emsc.searchParams.get('maxradius')).toBe('0.585');
  });

  it('keeps the catalogue that answered when the other fails', async () => {
    const catalog = createEarthquakeCatalog({
      fetch: (input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.includes('usgs.gov')) return Promise.resolve(jsonResponse({}, 503));
        return Promise.resolve(
          jsonResponse({
            features: [
              {
                properties: {
                  mag: 3.8,
                  time: '2024-01-13T09:08:27.97Z',
                  lat: 45.4378,
                  lon: 21.2947,
                  evtype: 'ke',
                },
              },
            ],
          }),
        );
      },
    });
    const result = await catalog.near(QUERY);
    expect(result.usgs).toEqual([]);
    expect(result.emsc).toHaveLength(1);
    expect(result.failed.map((failure) => failure.catalogue)).toEqual(['usgs']);
    expect(result.failed[0]?.error).toMatchObject({ code: 'earthquake_catalogue_failed' });
  });

  it('fails with a code when both catalogues answer an error', async () => {
    const catalog = createEarthquakeCatalog({
      fetch: () => Promise.resolve(jsonResponse({}, 503)),
    });
    await expect(catalog.near(QUERY)).rejects.toMatchObject({
      code: 'earthquake_catalogue_failed',
    });
  });

  it('asks USGS for the deep Vrancea earthquakes once a day', async () => {
    const urls: string[] = [];
    let now = new Date('2026-12-16T08:00:00Z');
    const catalog = createEarthquakeCatalog({
      fetch: (input) => {
        urls.push(
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
        );
        return Promise.resolve(
          jsonResponse({
            features: [
              {
                properties: {
                  mag: 7.5,
                  magType: 'mwc',
                  place: '4 km SE of Vrâncioaia, Romania',
                  time: Date.parse('1977-03-04T19:21:54Z'),
                  type: 'earthquake',
                },
                geometry: { coordinates: [26.761, 45.772, 94] },
              },
            ],
          }),
        );
      },
      now: () => now,
    });
    const first = await catalog.vrancea();
    expect(first.events[0]).toMatchObject({ magnitude: 7.5, depthKm: 94, magnitudeType: 'mwc' });
    expect(first.retrievedAt.toISOString()).toBe('2026-12-16T08:00:00.000Z');
    const url = new URL(urls[0] ?? '');
    expect(url.host).toBe('earthquake.usgs.gov');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      minlatitude: '45.2',
      maxlatitude: '46.1',
      minlongitude: '25.9',
      maxlongitude: '27.2',
      mindepth: '60',
      minmagnitude: '5',
      starttime: '1900-01-01',
    });
    now = new Date('2026-12-16T20:00:00Z');
    await catalog.vrancea();
    expect(urls).toHaveLength(1);
    now = new Date('2026-12-17T09:00:00Z');
    const later = await catalog.vrancea();
    expect(urls).toHaveLength(2);
    expect(later.retrievedAt.toISOString()).toBe('2026-12-17T09:00:00.000Z');
  });

  it('fails with a code when USGS does not answer the Vrancea query', async () => {
    const catalog = createEarthquakeCatalog({
      fetch: () => Promise.resolve(jsonResponse({}, 503)),
    });
    await expect(catalog.vrancea()).rejects.toMatchObject({ code: 'earthquake_catalogue_failed' });
  });

  it('names the nearest locality of the Vrancea earthquakes USGS lost the diacritics of', async () => {
    const urls: string[] = [];
    const catalog = createEarthquakeCatalog({
      fetch: (input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        urls.push(url);
        if (url.includes('geoserve')) {
          return Promise.resolve(
            jsonResponse({
              geonames: {
                features: [
                  { properties: { name: 'Paltin', distance: 7.7 } },
                  { properties: { name: 'Comandău', distance: 14.4 } },
                ],
              },
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            features: [
              {
                properties: {
                  mag: 7.74,
                  magType: 'mw',
                  place: '13 km ESE of Comand?u, Romania',
                  time: Date.parse('1940-11-10T01:39:07Z'),
                  type: 'earthquake',
                },
                geometry: { coordinates: [26.426, 45.72, 150] },
              },
              {
                properties: {
                  mag: 7.5,
                  magType: 'mwc',
                  place: '2 km N of Spulber, Romania',
                  time: Date.parse('1977-03-04T19:21:54Z'),
                  type: 'earthquake',
                },
                geometry: { coordinates: [26.761, 45.772, 94] },
              },
            ],
          }),
        );
      },
    });
    const { events } = await catalog.vrancea();
    expect(events.map((event) => event.place)).toEqual(['Comandău', 'Spulber']);
    const places = urls.filter((url) => url.includes('geoserve')).map((url) => new URL(url));
    expect(places).toHaveLength(1);
    expect(Object.fromEntries(places[0]?.searchParams ?? [])).toMatchObject({
      latitude: '45.720',
      longitude: '26.426',
      type: 'geonames',
      maxradiuskm: '50',
    });
  });

  it('names the locality of the EMSC earthquakes that USGS does not list', async () => {
    const places: string[] = [];
    let placesAnswer = 503;
    let now = new Date('2026-12-16T08:00:00Z');
    const catalog = createEarthquakeCatalog({
      now: () => now,
      fetch: (input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.includes('geoserve')) {
          places.push(url);
          return Promise.resolve(
            jsonResponse(
              { geonames: { features: [{ properties: { name: 'Ciacova', distance: 3.2 } }] } },
              placesAnswer,
            ),
          );
        }
        if (url.includes('usgs.gov')) {
          return Promise.resolve(
            jsonResponse({
              features: [
                {
                  properties: {
                    mag: 5.5,
                    place: '1 km SW of Ciacova, Romania',
                    time: Date.parse('1991-12-02T08:49:40Z'),
                    type: 'earthquake',
                  },
                  geometry: { coordinates: [21.12, 45.5, 10] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            features: [
              {
                properties: {
                  mag: 5.4,
                  time: '1991-12-02T08:49:50Z',
                  lat: 45.51,
                  lon: 21.13,
                  evtype: 'ke',
                },
              },
              {
                properties: {
                  mag: 3.8,
                  time: '2024-01-13T09:08:27.97Z',
                  lat: 45.4378,
                  lon: 21.2947,
                  evtype: 'ke',
                },
              },
            ],
          }),
        );
      },
    });
    const failed = await catalog.near(QUERY);
    expect(failed.emsc.map((event) => event.place)).toEqual([null, null]);
    placesAnswer = 200;
    const paused = await catalog.near(QUERY);
    expect(paused.emsc.map((event) => event.place)).toEqual([null, null]);
    expect(places).toHaveLength(1);
    now = new Date(now.getTime() + 11 * MINUTE_MS);
    const result = await catalog.near(QUERY);
    expect(result.usgs.map((event) => event.place)).toEqual(['Ciacova']);
    expect(result.emsc.map((event) => event.place)).toEqual([null, 'Ciacova']);
    expect(places).toHaveLength(2);
    expect(new URL(places[1] ?? '').searchParams.get('latitude')).toBe('45.438');
  });

  it('stops asking geoserve for ten minutes after it hangs, without holding the report', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let now = new Date('2026-12-16T08:00:00Z');
    let places = 0;
    const { logger, lines } = warnings();
    const catalog = createEarthquakeCatalog({
      logger,
      now: () => now,
      fetch: (input, init) => {
        const url = urlOf(input);
        if (url.includes('geoserve')) {
          places += 1;
          return hang(init);
        }
        if (url.includes('usgs.gov')) return Promise.resolve(jsonResponse({ features: [] }));
        return Promise.resolve(jsonResponse(emscEvents(6)));
      },
    });
    const pending = catalog.near(QUERY);
    await vi.advanceTimersByTimeAsync(3_000);
    const first = await pending;
    expect(first.emsc.map((event) => event.place)).toEqual(Array.from({ length: 6 }, () => null));
    expect(places).toBe(4);
    expect(lines).toEqual([
      ['earthquake locality lookup paused', { code: 'earthquake_catalogue_failed', pause_s: 600 }],
    ]);
    const second = await catalog.near(QUERY);
    expect(second.emsc).toHaveLength(6);
    expect(places).toBe(4);
    now = new Date(now.getTime() + 10 * MINUTE_MS);
    const retry = catalog.near(QUERY);
    await vi.advanceTimersByTimeAsync(3_000);
    await retry;
    expect(places).toBe(8);
    expect(lines).toHaveLength(2);
  });

  it('adds no locality wait when USGS hangs altogether', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let places = 0;
    const catalog = createEarthquakeCatalog({
      now: () => new Date('2026-12-16T08:00:00Z'),
      fetch: (input, init) => {
        const url = urlOf(input);
        if (url.includes('geoserve')) places += 1;
        if (url.includes('usgs.gov')) return hang(init);
        return Promise.resolve(jsonResponse(emscEvents(2)));
      },
    });
    const pending = Promise.allSettled([catalog.near(QUERY), catalog.vrancea()]);
    await vi.advanceTimersByTimeAsync(30_000);
    const [near, vrancea] = await pending;
    expect(near.status).toBe('fulfilled');
    if (near.status === 'fulfilled') {
      expect(near.value.failed.map((failure) => failure.catalogue)).toEqual(['usgs']);
      expect(near.value.emsc.map((event) => event.place)).toEqual([null, null]);
    }
    expect(vrancea.status).toBe('rejected');
    expect(places).toBe(0);
  });

  it('keeps the Vrancea reading for the day but asks again for the localities it missed', async () => {
    let now = new Date('2026-12-16T08:00:00Z');
    let placesAnswer = 503;
    let places = 0;
    let readings = 0;
    const catalog = createEarthquakeCatalog({
      now: () => now,
      fetch: (input) => {
        if (urlOf(input).includes('geoserve')) {
          places += 1;
          return Promise.resolve(jsonResponse(COMANDAU, placesAnswer));
        }
        readings += 1;
        return Promise.resolve(jsonResponse(vranceaEvents()));
      },
    });
    const first = await catalog.vrancea();
    expect(first.events.map((event) => event.place)).toEqual([null]);
    placesAnswer = 200;
    const paused = await catalog.vrancea();
    expect(paused.events.map((event) => event.place)).toEqual([null]);
    expect(places).toBe(1);
    now = new Date(now.getTime() + 11 * MINUTE_MS);
    const located = await catalog.vrancea();
    expect(located.events.map((event) => event.place)).toEqual(['Comandău']);
    expect(located.retrievedAt.toISOString()).toBe('2026-12-16T08:00:00.000Z');
    await catalog.vrancea();
    expect(places).toBe(2);
    expect(readings).toBe(1);
  });

  it('asks geoserve only for the six nearby earthquakes the report lists', async () => {
    const places: string[] = [];
    const catalog = createEarthquakeCatalog({
      fetch: (input) => {
        const url = urlOf(input);
        if (url.includes('geoserve')) {
          places.push(new URL(url).searchParams.get('latitude') ?? '');
          return Promise.resolve(jsonResponse(COMANDAU));
        }
        if (url.includes('usgs.gov')) return Promise.resolve(jsonResponse({ features: [] }));
        return Promise.resolve(jsonResponse(emscEvents(10)));
      },
    });
    const { emsc } = await catalog.near(QUERY);
    expect(places.toSorted()).toEqual(['45.440', '45.450', '45.460', '45.470', '45.480', '45.490']);
    expect(emsc.map((event) => event.place)).toEqual([
      ...Array.from({ length: 4 }, () => null),
      ...Array.from({ length: 6 }, () => 'Comandău'),
    ]);
  });

  it('asks geoserve only for the strongest and the latest Vrancea earthquakes', async () => {
    let places = 0;
    const catalog = createEarthquakeCatalog({
      fetch: (input) => {
        if (urlOf(input).includes('geoserve')) {
          places += 1;
          return Promise.resolve(jsonResponse(COMANDAU));
        }
        return Promise.resolve(jsonResponse(damagedVranceaEvents()));
      },
    });
    const { events } = await catalog.vrancea();
    expect(places).toBe(5);
    expect(events.map((event) => event.place)).toEqual([
      'Comandău',
      'Comandău',
      'Comandău',
      'Comand?u',
      'Comandău',
      'Comand?u',
      'Comandău',
    ]);
  });

  it('gives the localities of a report three seconds in all', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let places = 0;
    const { logger, lines } = warnings();
    const catalog = createEarthquakeCatalog({
      logger,
      now: () => new Date('2026-12-16T08:00:00Z'),
      fetch: (input, init) => {
        const url = urlOf(input);
        if (url.includes('geoserve')) {
          places += 1;
          return answerAfter(2_000, COMANDAU, init);
        }
        if (url.includes('usgs.gov')) return Promise.resolve(jsonResponse({ features: [] }));
        return Promise.resolve(jsonResponse(emscEvents(6)));
      },
    });
    let settled = false;
    const pending = catalog.near(QUERY).then((result) => {
      settled = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(settled).toBe(true);
    const { emsc } = await pending;
    expect(emsc.filter((event) => event.place === 'Comandău')).toHaveLength(4);
    expect(places).toBe(6);
    expect(lines).toHaveLength(1);
  });
});
