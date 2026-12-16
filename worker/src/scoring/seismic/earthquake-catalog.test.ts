import { describe, expect, it } from 'vitest';

import { createEarthquakeCatalog } from './earthquake-catalog.ts';

const QUERY = { longitude: 21.18007, latitude: 45.72912 };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('createEarthquakeCatalog', () => {
  it('asks both catalogues around the address and parses their events', async () => {
    const urls: string[] = [];
    const catalog = createEarthquakeCatalog((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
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
    const catalog = createEarthquakeCatalog((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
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
    });
    const result = await catalog.near(QUERY);
    expect(result.usgs).toEqual([]);
    expect(result.emsc).toHaveLength(1);
    expect(result.failed.map((failure) => failure.catalogue)).toEqual(['usgs']);
    expect(result.failed[0]?.error).toMatchObject({ code: 'earthquake_catalogue_failed' });
  });

  it('fails with a code when both catalogues answer an error', async () => {
    const catalog = createEarthquakeCatalog(() => Promise.resolve(jsonResponse({}, 503)));
    await expect(catalog.near(QUERY)).rejects.toMatchObject({
      code: 'earthquake_catalogue_failed',
    });
  });

  it('asks USGS for the deep Vrancea earthquakes once a day', async () => {
    const urls: string[] = [];
    let now = new Date('2026-12-16T08:00:00Z');
    const catalog = createEarthquakeCatalog(
      (input) => {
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
      () => now,
    );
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
    const catalog = createEarthquakeCatalog(() => Promise.resolve(jsonResponse({}, 503)));
    await expect(catalog.vrancea()).rejects.toMatchObject({ code: 'earthquake_catalogue_failed' });
  });

  it('names the nearest locality of the Vrancea earthquakes USGS lost the diacritics of', async () => {
    const urls: string[] = [];
    const catalog = createEarthquakeCatalog((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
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
    const catalog = createEarthquakeCatalog((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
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
    });
    const failed = await catalog.near(QUERY);
    expect(failed.emsc.map((event) => event.place)).toEqual([null, null]);
    placesAnswer = 200;
    const result = await catalog.near(QUERY);
    expect(result.usgs.map((event) => event.place)).toEqual(['Ciacova']);
    expect(result.emsc.map((event) => event.place)).toEqual([null, 'Ciacova']);
    expect(places).toHaveLength(2);
    expect(new URL(places[1] ?? '').searchParams.get('latitude')).toBe('45.438');
  });
});
