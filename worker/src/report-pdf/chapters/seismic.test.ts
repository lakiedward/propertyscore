import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { reportInputSchema, toReportData, type ReportLocale } from '../report-data.ts';
import { seismicChapter } from './seismic.ts';

async function readJson(name: string): Promise<Record<string, unknown>> {
  const text = await readFile(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
  return JSON.parse(text) as Record<string, unknown>;
}

async function avrigReport(locale: ReportLocale, withVrancea = true) {
  const example = await readJson('example-report.json');
  const avrig = await readJson('seismic-vrancea-avrig.json');
  const result = example.result as Record<string, unknown>;
  const seismic = result.seismic as Record<string, unknown>;
  return toReportData(
    reportInputSchema.parse({
      ...example,
      locale,
      address_text: avrig.address_text,
      latitude: avrig.latitude,
      longitude: avrig.longitude,
      result: {
        ...result,
        city: avrig.city,
        seismic: {
          ...seismic,
          ag_g: avrig.ag_g,
          level: avrig.level,
          building: null,
          earthquakes: avrig.earthquakes,
          ...(withVrancea ? { vrancea: avrig.vrancea } : {}),
        },
      },
    }),
  );
}

function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function siteCopy(locale: ReportLocale) {
  const file = new URL(`../../../../src/i18n/locales/${locale}/smartCheck.json`, import.meta.url);
  const messages = JSON.parse(await readFile(file, 'utf8')) as {
    report: { chapters: { seismic: Record<string, Record<string, unknown>> } };
  };
  return messages.report.chapters.seismic;
}

function fill(template: unknown, values: Record<string, string>): string {
  return String(template).replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '');
}

describe('seismic chapter, Vrancea block', () => {
  it('leads with the strongest Vrancea earthquake for Strada Avrig 62', async () => {
    const chapter = seismicChapter(await avrigReport('ro'));
    const html = text(chapter?.html ?? '');
    expect(html).toContain('Cel mai puternic cutremur din Vrancea: 7,7, în 1940, la circa 140 km');
    expect(html).toContain(
      'Cutremurele mari vin din Vrancea, de la 120–160 km distanță și de la 90–150 km adâncime. Ultimul de cel puțin 5: 5,3, pe 18 noiembrie 2026.',
    );
    expect(html).toContain('Cutremurele mari din Vrancea');
    expect(html).toContain('4 martie 1977 lângă Spulber · la 94 km adâncime 156 km');
    expect(html).toContain(
      '18 noiembrie 2026 cel mai recent · lângă Comandău · la 127 km adâncime 141 km',
    );
    expect(html).toContain('În jur, sub 60 km');
    expect(html).toContain('29 august 2013 lângă Cetatea · la 9 km adâncime 58 km');
    expect(html).toContain('26 ianuarie 2008 lângă Răcari 39 km');
    expect(html).toContain('din 1900 încoace, magnitudine de cel puțin 3,5');
    expect(html).toContain(
      'Vrancea: catalogul USGS, din 1900 încoace, magnitudine de cel puțin 5, focar la cel puțin 60 km adâncime, citite pe 16 decembrie 2026.',
    );
    expect(html).toContain('din cauza cutremurelor mari din Vrancea, aflată la circa 140 km.');
    expect(chapter?.maps).toHaveLength(1);
    const map = chapter?.maps[0];
    const tags = map?.markers.map((marker) => text(marker.html)).filter(Boolean) ?? [];
    expect(tags).toEqual(
      expect.arrayContaining([
        '1940',
        '1977',
        '1986',
        '2011',
        'Ploiești',
        '25 km',
        '50 km',
        'Strada Avrig 62',
      ]),
    );
    expect(map?.layers).toHaveLength(2);
  });

  it('writes the same block in English', async () => {
    const html = text(seismicChapter(await avrigReport('en'))?.html ?? '');
    expect(html).toContain('Strongest Vrancea earthquake: 7.7, in 1940, about 140 km away');
    expect(html).toContain('The latest of 5 or higher: 5.3, on 18 November 2026.');
    expect(html).toContain('Nearby, within 60 km');
    expect(html).toContain('The major earthquakes from Vrancea');
    expect(html).toContain('about 140 km away. Ask for the year of construction');
    expect(html).toContain(
      'Vrancea: the USGS catalogue, since 1900, magnitude 5 or higher, focus at least 60 km deep, retrieved on 16 December 2026.',
    );
  });

  it('uses the same Vrancea texts as the site in both languages', async () => {
    for (const locale of ['ro', 'en'] as const) {
      const html = text(seismicChapter(await avrigReport(locale))?.html ?? '');
      const copy = await siteCopy(locale);
      const isRo = locale === 'ro';
      const conclusion = copy.conclusion as Record<string, Record<string, unknown>>;
      expect(html).toContain(
        fill(copy.headline?.vrancea, {
          magnitude: isRo ? '7,7' : '7.7',
          year: '1940',
          km: '140',
        }),
      );
      expect(html).toContain(
        fill(copy.lead?.vrancea, {
          distance: '120–160',
          depth: '90–150',
          floor: '5',
          magnitude: isRo ? '5,3' : '5.3',
          date: isRo ? '18 noiembrie 2026' : '18 November 2026',
        }),
      );
      expect(html).toContain(String(copy.vrancea?.title));
      expect(html).toContain(fill(conclusion.high?.bodyVrancea, { vrancea: '140' }));
    }
  });

  it('keeps the nearby headline and list of an older report without the Vrancea block', async () => {
    const chapter = seismicChapter(await avrigReport('ro', false));
    const html = text(chapter?.html ?? '');
    expect(html).toContain('Cel mai puternic cutremur din jur: 4,0, în 2013');
    expect(html).toContain('Cele mai puternice cutremure la mai puțin de 60 km');
    expect(html).not.toContain('Cutremurele mari din Vrancea');
    expect(chapter?.maps).toHaveLength(1);
    expect(chapter?.maps[0]?.markers.some((marker) => marker.html.includes('se-lb'))).toBe(false);
    expect(html).toContain(
      'Zona e în partea de sus a scalei din codul seismic. Cere anul construcției, expertiza tehnică și dacă blocul a fost consolidat.',
    );
    expect(html).not.toContain('din cauza cutremurelor mari din Vrancea');
  });

  it('shows the Vrancea list without a map when no earthquake was found nearby', async () => {
    const report = await avrigReport('ro');
    const seismic = report.sections.seismic;
    if (!seismic?.earthquakes) throw new Error('Missing seismic fixture');
    const chapter = seismicChapter({
      ...report,
      sections: {
        ...report.sections,
        seismic: { ...seismic, earthquakes: { ...seismic.earthquakes, events: [] } },
      },
    });
    expect(chapter?.maps.map((map) => map.id)).toEqual(['map-seismic']);
    expect(text(chapter?.html ?? '')).toContain('Cutremurele mari din Vrancea');
  });

  it('ignores a Vrancea block it cannot read', async () => {
    const example = await readJson('example-report.json');
    const result = example.result as Record<string, unknown>;
    const report = toReportData(
      reportInputSchema.parse({
        ...example,
        result: {
          ...result,
          seismic: { ...(result.seismic as object), vrancea: { distance_km: 'far' } },
        },
      }),
    );
    expect(report.sections.seismic?.vrancea).toBeNull();
  });
});
