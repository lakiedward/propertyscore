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
    .replace(/\s+/g, ' ')
    .trim();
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
    expect(html).toContain('4 martie 1977 la 94 km adâncime 156 km');
    expect(html).toContain('18 noiembrie 2026 cel mai recent · la 127 km adâncime 141 km');
    expect(html).toContain('În jur, sub 60 km');
    expect(html).toContain('29 august 2013 la 9 km adâncime 58 km');
    expect(html).toContain('26 ianuarie 2008 39 km');
    expect(html).toContain('din 1900 încoace, magnitudine de cel puțin 3,5');
    expect(html).toContain(
      'Vrancea: catalogul USGS, din 1900 încoace, magnitudine de cel puțin 5, focar la cel puțin 60 km adâncime.',
    );
    expect(html).toContain('din cauza cutremurelor mari din Vrancea, aflată la circa 140 km.');
    const pointer = chapter?.maps[0]?.markers.find((marker) => marker.html.includes('se-vr'));
    expect(pointer?.html).toContain('Vrancea, 140 km');
  });

  it('writes the same block in English', async () => {
    const html = text(seismicChapter(await avrigReport('en'))?.html ?? '');
    expect(html).toContain('Strongest Vrancea earthquake: 7.7, in 1940, about 140 km away');
    expect(html).toContain('The latest of 5 or higher: 5.3, on 18 November 2026.');
    expect(html).toContain('Nearby, within 60 km');
    expect(html).toContain('The major earthquakes from Vrancea');
    expect(html).toContain('about 140 km away. Ask for the year of construction');
  });

  it('keeps the nearby headline and list of an older report without the Vrancea block', async () => {
    const chapter = seismicChapter(await avrigReport('ro', false));
    const html = text(chapter?.html ?? '');
    expect(html).toContain('Cel mai puternic cutremur din jur: 4,0, în 2013');
    expect(html).toContain('Cele mai puternice cutremure la mai puțin de 60 km');
    expect(html).not.toContain('Cutremurele mari din Vrancea');
    expect(chapter?.maps[0]?.markers.some((marker) => marker.html.includes('se-vr'))).toBe(false);
    expect(html).toContain('din cauza cutremurelor mari din Vrancea, aflată la circa 140 km.');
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
    expect(chapter?.maps).toEqual([]);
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
