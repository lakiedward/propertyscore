import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import {
  reportInputSchema,
  toReportData,
  type ReportData,
  type ReportLocale,
} from '../report-data.ts';
import { greenChapter, nearbyPark } from './green.ts';

type Green = NonNullable<ReportData['sections']['green']>;
type Park = Green['parks'][number];

async function exampleReport(locale: ReportLocale): Promise<ReportData> {
  const text = await readFile(new URL('../fixtures/example-report.json', import.meta.url), 'utf8');
  return toReportData(reportInputSchema.parse({ ...(JSON.parse(text) as object), locale }));
}

function park(id: string, name: string | null, area_ha: number, walk_m: number): Park {
  return { id, name, area_ha, amenities: [], walk_m, center: [24.15, 45.79] };
}

const DIACONUL_CORESSI_PARKS = [
  { ...park('titeica', 'Parcul Gheorghe Țițeica', 0.22, 5), amenities: ['playground'] },
  park('policlinicii', 'Parcul Policlinicii', 0.23, 685),
  park('tineretului', 'Parcul Tineretului', 1.19, 800),
  park('vasile-aaron', 'Parcul Vasile Aaron', 0.95, 1053),
  park('muzeului', 'Parcul Muzeului', 0.25, 1100),
  park('cetatii', 'Parcul Cetății', 1.81, 1120),
];

function withParks(report: ReportData, parks: Park[], distance_method = 'pedestrian_routing') {
  const section = report.sections.green;
  if (!section) throw new Error('The example report has no green section');
  return {
    ...report,
    sections: { ...report.sections, green: { ...section, distance_method, parks } },
  };
}

function listedNames(html: string): string[] {
  return [...html.matchAll(/<span class="gz-pc-h">.*?<b>(.*?)<\/b>/gu)].map(
    (match) => match[1] ?? '',
  );
}

describe('greenChapter', () => {
  it.each([
    ['ro', 'Cel mai aproape parc: Parcul Gheorghe Țițeica, la 1 min pe jos'],
    ['en', 'Nearest park: Parcul Gheorghe Țițeica, 1 min on foot'],
  ] as const)(
    'lists the small park next to the address of report #106 and names it in %s',
    async (locale, title) => {
      const report = withParks(await exampleReport(locale), DIACONUL_CORESSI_PARKS);
      const html = greenChapter(report)?.html ?? '';

      expect(html).toContain(`<h2>${title}</h2>`);
      expect(listedNames(html)).toEqual([
        'Parcul Gheorghe Țițeica',
        'Parcul Tineretului',
        'Parcul Cetății',
      ]);
      expect(nearbyPark(report)).toEqual({
        name: 'Parcul Gheorghe Țițeica',
        minutes: 1,
        isEstimated: false,
      });
    },
  );

  it.each([
    ['ro', '0,6% din suprafața pe 500 m e spațiu verde, față de 4,6% media orașului.'],
    ['en', '0.6% of the area within 500 m is green space, compared with the city average of 4.6%.'],
  ] as const)(
    'keeps the decimal of the green shares of report #106 in %s',
    async (locale, text) => {
      const report = withParks(await exampleReport(locale), DIACONUL_CORESSI_PARKS);
      const html =
        greenChapter({
          ...report,
          sections: {
            ...report.sections,
            green: {
              ...report.sections.green,
              share: { '500': 0.006, '1000': 0.02 },
              city_avg_share_near: 0.046,
            },
          },
        })?.html ?? '';

      expect(html).toContain(text);
    },
  );

  it('prints whole green shares without a decimal', async () => {
    const report = withParks(await exampleReport('ro'), DIACONUL_CORESSI_PARKS);

    expect(greenChapter(report)?.html).toContain(
      '21% din suprafața pe 500 m e spațiu verde, față de 7% media orașului.',
    );
  });

  it('keeps the large parks headline when the nearest park is 301 m away', async () => {
    const report = withParks(await exampleReport('ro'), [
      park('near', 'Parcul Mic', 0.3, 301),
      park('large', 'Parcul Mare', 2, 800),
    ]);
    const html = greenChapter(report)?.html ?? '';

    expect(nearbyPark(report)).toBeUndefined();
    expect(html).toContain('<h2>1 parc mare, la cel mult 10 minute pe jos</h2>');
    expect(listedNames(html)).toEqual(['Parcul Mare']);
  });

  it.each([
    ['ro', 'Cel mai aproape parc: un spațiu verde fără nume, la circa 3 min pe jos'],
    ['en', 'Nearest park: an unnamed green space, about 3 min on foot'],
  ] as const)('names an unnamed, estimated nearby park in %s', async (locale, title) => {
    const report = withParks(
      await exampleReport(locale),
      [park('unnamed', null, 0.1, 240)],
      'straight_line',
    );

    expect(greenChapter(report)?.html).toContain(`<h2>${title}</h2>`);
  });

  it.each([
    ['ro', 0.5, 'cât verde e în jur și cât de aproape sunt parcurile mari'],
    ['ro', undefined, 'cât verde e în jur și cât de aproape sunt parcurile mari'],
    ['ro', 0.2, 'cât verde e în jur și cât de aproape sunt parcurile, inclusiv cele mici'],
    ['en', 0.5, 'the amount of green space nearby and the distance to large parks'],
    ['en', 0.2, 'how much green is around and how close the parks are, small ones included'],
  ] as const)(
    'says what the %s score takes into account with a %s ha small park threshold',
    async (locale, smallMinHa, text) => {
      const report = await exampleReport(locale);
      const section = report.sections.green;
      if (!section) throw new Error('The example report has no green section');
      const scored = {
        ...report,
        sections: {
          ...report.sections,
          green: { ...section, thresholds: { small_full_m: 300, small_min_ha: smallMinHa } },
        },
      };

      expect(greenChapter(scored)?.html).toContain(text);
    },
  );

  it('uses the near park distance of the report thresholds', async () => {
    const report = withParks(await exampleReport('ro'), [park('near', 'Parcul Mic', 0.3, 280)]);
    const stricter = {
      ...report,
      sections: {
        ...report.sections,
        green: { ...report.sections.green, thresholds: { small_full_m: 250 } },
      },
    };

    expect(nearbyPark(report)?.name).toBe('Parcul Mic');
    expect(nearbyPark(stricter)).toBeUndefined();
  });

  it('outlines the listed parks and sets the nearby park bubble on the outline side away from the address, at its middle latitude', async () => {
    const base = await exampleReport('ro');
    const lng = base.longitude;
    const lat = base.latitude;
    const square = (id: string, west: number, south: number, size: number) => ({
      type: 'Feature' as const,
      properties: { id },
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          [
            [west, south],
            [west + size, south],
            [west + size, south + size],
            [west, south + size],
            [west, south],
          ],
        ],
      },
    });
    const near = {
      ...park('near', 'Parcul Mic', 0.2, 40),
      center: [lng + 0.0006, lat] as [number, number],
    };
    const large = {
      ...park('large', 'Parcul Mare', 2, 900),
      center: [lng, lat + 0.01] as [number, number],
    };
    const report = withParks(base, [near, large, park('far', 'Parcul Mic Departe', 0.3, 1200)]);
    const green = report.sections.green;
    const areas = {
      type: 'FeatureCollection' as const,
      features: [
        square('near', lng + 0.0002, lat - 0.0003, 0.0008),
        square('large', lng - 0.002, lat + 0.009, 0.004),
        square('far', lng - 0.01, lat - 0.01, 0.001),
      ],
    };
    const map = greenChapter({
      ...report,
      sections: { ...report.sections, green: { ...green, areas } },
    })?.maps[0];

    expect(map?.layers[1]).toEqual({
      kind: 'line',
      data: { ...areas, features: [areas.features[0], areas.features[1]] },
      color: '#2B4A10',
      width: 2,
    });
    const marker = map?.markers[0];
    expect(marker).toMatchObject({ anchor: 'left', offset: [4, 0] });
    expect(marker?.position[0]).toBeCloseTo(lng + 0.001, 9);
    expect(marker?.position[1]).toBeCloseTo(lat + 0.0001, 9);
    expect(map?.markers[1]?.position).toEqual(large.center);
    expect(map?.markers[1]).not.toHaveProperty('anchor');
  });

  it('sets the bubble of a nearby park west of the address on the west side of its outline', async () => {
    const base = await exampleReport('ro');
    const lng = base.longitude;
    const lat = base.latitude;
    const near = {
      ...park('near', 'Parcul Mic', 0.2, 40),
      center: [lng - 0.0006, lat] as [number, number],
    };
    const report = withParks(base, [near]);
    const areas = {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: { id: 'near' },
          geometry: {
            type: 'Polygon' as const,
            coordinates: [
              [
                [lng - 0.001, lat - 0.0002],
                [lng + 0.0001, lat - 0.0002],
                [lng + 0.0001, lat + 0.0004],
                [lng - 0.001, lat + 0.0004],
                [lng - 0.001, lat - 0.0002],
              ],
            ],
          },
        },
      ],
    };
    const marker = greenChapter({
      ...report,
      sections: { ...report.sections, green: { ...report.sections.green, areas } },
    })?.maps[0]?.markers[0];

    expect(marker).toMatchObject({ anchor: 'right', offset: [-4, 0] });
    expect(marker?.position[0]).toBeCloseTo(lng - 0.001, 9);
    expect(marker?.position[1]).toBeCloseTo(lat + 0.0001, 9);
  });

  it('has no nearby park without green data', async () => {
    const report = await exampleReport('ro');

    expect(nearbyPark({ ...report, sections: { ...report.sections, green: null } })).toBe(
      undefined,
    );
  });
});
