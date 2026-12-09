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

  it('has no nearby park without green data', async () => {
    const report = await exampleReport('ro');

    expect(nearbyPark({ ...report, sections: { ...report.sections, green: null } })).toBe(
      undefined,
    );
  });
});
