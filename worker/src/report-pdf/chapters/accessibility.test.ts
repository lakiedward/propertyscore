import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import {
  reportInputSchema,
  toReportData,
  type ReportData,
  type ReportLocale,
} from '../report-data.ts';
import { accessibilityChapter } from './accessibility.ts';

type Accessibility = NonNullable<ReportData['sections']['accessibility']>;
type Stop = Extract<Accessibility, { status: 'scored' }>['stops'][number];

async function withStops(
  locale: ReportLocale,
  stops: (current: Stop[]) => Stop[],
): Promise<string> {
  const text = await readFile(new URL('../fixtures/example-report.json', import.meta.url), 'utf8');
  const report = toReportData(reportInputSchema.parse({ ...(JSON.parse(text) as object), locale }));
  const section = report.sections.accessibility;
  if (section?.status !== 'scored') throw new Error('The example report has no scored transit');
  const changed = { ...section, stops: stops(section.stops) };
  return (
    accessibilityChapter({ ...report, sections: { ...report.sections, accessibility: changed } })
      ?.html ?? ''
  );
}

function headline(html: string): string {
  return /<div class="ch-head".*?<h2>(.*?)<\/h2>/u.exec(html)?.[1] ?? '';
}

describe('accessibilityChapter', () => {
  it.each([
    ['ro', '1 stație la 2 minute pe jos și '],
    ['en', '1 stop within a 2-minute walk and '],
  ] as const)('counts the stops of report #114 like the site in %s', async (locale, title) => {
    const html = await withStops(locale, (stops) => {
      const [first] = stops;
      if (!first) throw new Error('The example report has no stop');
      return [{ ...first, name: 'Primarie', walk_min: 2 }];
    });

    expect(headline(html)).toContain(title);
  });

  it('counts every stop and the walk to the farthest one, rounded and at least 1 min', async () => {
    const all = await withStops('ro', (stops) =>
      stops.map((stop, index) => ({ ...stop, walk_min: index === 0 ? 7.6 : 0.2 })),
    );
    const close = await withStops('ro', (stops) => stops.map((stop) => ({ ...stop, walk_min: 0 })));

    expect(headline(all)).toMatch(/^6 stații la 8 minute pe jos și /u);
    expect(headline(close)).toMatch(/^6 stații la 1 minut pe jos și /u);
  });

  it.each([
    ['ro', 1, '2 stații la 1 minut pe jos și '],
    ['ro', 20, '2 stații la 20 de minute pe jos și '],
    ['en', 1, '2 stops within a 1-minute walk and '],
    ['en', 8, '2 stops within an 8-minute walk and '],
    ['en', 11, '2 stops within an 11-minute walk and '],
    ['en', 12, '2 stops within a 12-minute walk and '],
  ] as const)(
    'writes the walk to the farthest stop in %s for %i min',
    async (locale, minutes, title) => {
      const html = await withStops(locale, (stops) =>
        stops.slice(0, 2).map((stop) => ({ ...stop, walk_min: minutes })),
      );

      expect(headline(html)).toContain(title);
    },
  );

  it('says there is no stop near the address', async () => {
    const html = await withStops('ro', () => []);

    expect(headline(html)).toBe('Nicio stație de transport public lângă adresă');
  });
});
