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
});
