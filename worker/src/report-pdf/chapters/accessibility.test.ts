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

type Reach = NonNullable<Extract<Accessibility, { status: 'scored' }>['reach']>;

async function withReach(locale: ReportLocale, patch: Partial<Reach>): Promise<string> {
  const text = await readFile(new URL('../fixtures/example-report.json', import.meta.url), 'utf8');
  const report = toReportData(reportInputSchema.parse({ ...(JSON.parse(text) as object), locale }));
  const section = report.sections.accessibility;
  if (section?.status !== 'scored' || !section.reach) {
    throw new Error('The example report has no reach block');
  }
  const changed = { ...section, reach: { ...section.reach, ...patch } };
  return (
    accessibilityChapter({ ...report, sections: { ...report.sections, accessibility: changed } })
      ?.html ?? ''
  );
}

function reachFigure(html: string): string {
  return /<div class="acn-big">(.*?)<\/div>/u.exec(html)?.[1] ?? '';
}

function reachSentence(html: string): string {
  return /<p class="acn-s">(.*?)<\/p>/u.exec(html)?.[1] ?? '';
}

describe('accessibilityChapter reach card', () => {
  it.each([
    ['ro', 34.4, '<b>34%</b><span>din oraș</span>'],
    ['ro', 3.53, '<b>3,5%</b><span>din oraș</span>'],
    ['ro', 0.42, '<b>0,4%</b><span>din oraș</span>'],
    ['ro', 0.04, '<span>sub</span><b>0,1%</b><span>din oraș</span>'],
    ['ro', 0, '<span>sub</span><b>1%</b><span>din oraș</span>'],
    ['en', 0.42, '<b>0.4%</b><span>of the city</span>'],
    ['en', 0, '<span>under</span><b>1%</b><span>of the city</span>'],
  ] as const)('shows the %s share %d%% without a zero', async (locale, sharePct, figure) => {
    const html = await withReach(locale, { share_pct: sharePct });

    expect(reachFigure(html)).toBe(figure);
  });

  it.each([
    [
      'ro',
      34,
      'În <b>15 min</b> ajungi în peste o treime din oraș, pe jos sau cu transportul public, cum e mai repede.',
    ],
    [
      'ro',
      12,
      'În <b>15 min</b> ajungi în peste o zecime din oraș, pe jos sau cu transportul public, cum e mai repede.',
    ],
    [
      'ro',
      0.4,
      'În <b>15 min</b> ajungi în zona din jurul casei, pe jos sau cu transportul public, cum e mai repede.',
    ],
    [
      'en',
      0.4,
      'In <b>15 min</b> you reach the area around your home, on foot or by public transport, whichever is faster.',
    ],
  ] as const)('writes the %s sentence for %d%% of the city', async (locale, sharePct, sentence) => {
    const html = await withReach(locale, { minutes: 15, share_pct: sharePct });

    expect(reachSentence(html)).toBe(sentence);
  });

  it('says no neighbourhood is reached and keeps to the area around the home', async () => {
    const html = await withReach('ro', { share_pct: 40, neighbourhoods_reached: 0 });

    expect(html).toContain('<p class="acn-n">Niciun cartier, plecând la 8 dimineața.</p>');
    expect(reachSentence(html)).toContain('zona din jurul casei');
    expect(html).not.toContain('de minute</b>');
  });
});

async function withDestinations(
  locale: ReportLocale,
  change: (current: Accessibility['destinations']) => Accessibility['destinations'],
): Promise<string> {
  const text = await readFile(new URL('../fixtures/example-report.json', import.meta.url), 'utf8');
  const report = toReportData(reportInputSchema.parse({ ...(JSON.parse(text) as object), locale }));
  const section = report.sections.accessibility;
  if (section?.status !== 'scored') throw new Error('The example report has no scored transit');
  const changed = { ...section, destinations: change(section.destinations) };
  return (
    accessibilityChapter({ ...report, sections: { ...report.sections, accessibility: changed } })
      ?.html ?? ''
  );
}

function visibleText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ');
}

describe('accessibilityChapter trip wording', () => {
  it.each([
    ['ro', 'cu metroul, fără schimbare', 'cu transportul public', /\blinia\b/iu],
    ['en', 'by metro, no changes', 'on public transport', /\bline\b|in transit/iu],
  ] as const)(
    'names the metro from the GTFS mode „subway” and never says „line” in %s',
    async (locale, metroTrip, legend, word) => {
      const html = await withDestinations(locale, (destinations) => {
        const target = destinations.findIndex((item) => !item.by_walking && item.route !== null);
        return destinations.map((destination, index) =>
          index === target && destination.route
            ? {
                ...destination,
                transfers: 0,
                route: { ...destination.route, ref: 'M2', mode: 'subway' },
              }
            : destination,
        );
      });
      const text = visibleText(html);

      expect(text).toContain(`M2 ${metroTrip}`);
      expect(html).toMatch(new RegExp(`<div class="legkey">.*${legend}</span></div>`, 'u'));
      expect(text).not.toMatch(word);
    },
  );

  it.each([
    ['ro', 'pe jos, mai repede decât cu transportul public'],
    ['en', 'on foot, faster than taking public transport'],
  ] as const)('says walking beats public transport in %s', async (locale, phrase) => {
    const html = await withDestinations(locale, (destinations) =>
      destinations.map((destination, index) =>
        index === 0 ? { ...destination, by_walking: true } : destination,
      ),
    );

    expect(visibleText(html)).toContain(phrase);
  });
});
