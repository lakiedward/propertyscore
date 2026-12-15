import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { categoryPoints, scoreCard } from '../components.ts';
import {
  reportInputSchema,
  toReportData,
  type ReportData,
  type ReportLocale,
} from '../report-data.ts';
import { accessibilityChapter } from './accessibility.ts';
import { airIndustryChapter } from './air-industry.ts';
import { fifteenMinuteChapter } from './fifteen-minute.ts';
import { noiseChapter } from './noise.ts';
import { summaryChapter } from './summary.ts';

// Report no. 140 (Bd. Unirii 20, București, area score 73): the real scores from
// production on top of the example sections. QA on v0.1.36 found these on its PDF.
async function report140(
  locale: ReportLocale,
  categories: Record<string, Record<string, unknown>> = {},
): Promise<ReportData> {
  const read = async (name: string) =>
    JSON.parse(await readFile(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')) as {
      result: Record<string, unknown>;
    } & Record<string, unknown>;
  const example = await read('example-report.json');
  const scores = (await read('report-140-scores.json')) as unknown as {
    categories: Record<string, Record<string, unknown>>;
  } & Record<string, unknown>;
  const input = {
    ...example,
    number: 140,
    address_text: 'Bulevardul Unirii 20, Bucharest',
    latitude: 44.4265946,
    longitude: 26.0992554,
    locale,
    result: {
      ...example.result,
      ...scores,
      categories: Object.fromEntries(
        Object.entries(scores.categories).map(([key, summary]) => [
          key,
          { ...summary, ...categories[key] },
        ]),
      ),
    },
  };
  return toReportData(reportInputSchema.parse(input));
}

const text = (html: string) => html.replace(/<[^>]+>/gu, '');

describe('report 140 PDF: standing', () => {
  it.each(['ro', 'en'] as const)('never writes better than 100%% (%s)', async (locale) => {
    const report = await report140(locale);
    const html = [
      summaryChapter(report),
      accessibilityChapter(report),
      fifteenMinuteChapter(report),
    ]
      .map((chapter) => text(chapter?.html ?? ''))
      .join(' ');

    expect(html).not.toMatch(/(decât|than) 100%/u);
  });

  it.each([
    { locale: 'ro', best: 'Printre cele mai bune zone din București' },
    { locale: 'en', best: 'Among the best areas in București' },
  ] as const)('calls accessibility at 100 among the best in $locale', async ({ locale, best }) => {
    const report = await report140(locale);
    const html = text(accessibilityChapter(report)?.html ?? '');

    expect(html).toContain(best);
    expect(html).toContain(
      locale === 'ro'
        ? 'Transportul public de aici e printre cele mai bune din București.'
        : 'Public transport here is among the best in București.',
    );
  });

  it.each([
    {
      percentile: 1,
      ro: 'Printre cele mai slabe zone din București',
      en: 'Among the weakest areas in București',
    },
    { percentile: 2, ro: 'Mai bine decât 2% din București', en: 'Better than 2% of București' },
    { percentile: 98, ro: 'Mai bine decât 98% din București', en: 'Better than 98% of București' },
    {
      percentile: 99,
      ro: 'Printre cele mai bune zone din București',
      en: 'Among the best areas in București',
    },
  ])('words the shared score card at percentile $percentile', async ({ percentile, ro, en }) => {
    for (const [locale, expected] of [
      ['ro', ro],
      ['en', en],
    ] as const) {
      const report = await report140(locale, { safety: { percentile } });
      expect(text(scoreCard('safety', report))).toContain(expected);
    }
  });

  it('keeps the old area-count wording between 2 and 98', async () => {
    const report = await report140('ro', { safety: { percentile: 40, histogram_unit: 'cells' } });

    expect(text(scoreCard('safety', report))).toContain(
      'Mai bine decât 40% din zonele din București',
    );
  });

  it.each([
    { locale: 'ro', percentile: 99, expected: 'Printre cele mai liniștite zone din București' },
    { locale: 'en', percentile: 1, expected: 'Among the noisiest areas in București' },
  ] as const)(
    'keeps the quieter wording on noise ($locale)',
    async ({ locale, percentile, expected }) => {
      const report = await report140(locale, { noise: { percentile } });

      expect(text(noiseChapter(report)?.html ?? '')).toContain(expected);
    },
  );

  it.each([
    {
      locale: 'ro',
      percentile: 100,
      expected: 'Aici ai la îndemână mai mult decât aproape oriunde în București.',
    },
    {
      locale: 'en',
      percentile: 1,
      expected: 'Less is within reach here than almost anywhere in București.',
    },
  ] as const)(
    'words the 15-minute lead at $percentile ($locale)',
    async ({ locale, percentile, expected }) => {
      const report = await report140(locale, { fifteen_minute: { percentile } });

      expect(text(fifteenMinuteChapter(report)?.html ?? '')).toContain(expected);
    },
  );

  it.each([
    { locale: 'ro', expected: 'peste 99% din oraș are un scor mai mic' },
    { locale: 'en', expected: 'over 99% of the city scores lower' },
  ] as const)(
    'writes over 99% when the area percentile is 100 ($locale)',
    async ({ locale, expected }) => {
      const report = await report140(locale);
      const html = text(
        summaryChapter({ ...report, zone: { ...report.zone, percentile: 100 } }).html,
      );

      expect(html).toContain(expected);
    },
  );
});

describe('report 140 PDF: where the points come from', () => {
  it.each([
    { locale: 'ro', air: 'Aer 3,0', lost: 'pierdut 27,0' },
    { locale: 'en', air: 'Air 3.0', lost: 'lost 27.0' },
  ] as const)('adds up to 73.0 and 100.0 ($locale)', async ({ locale, air, lost }) => {
    const report = await report140(locale);
    const chips = [
      ...summaryChapter(report).html.matchAll(/<span class="fchip[^"]*"[^>]*>(.*?)<\/b><\/span>/gu),
    ].map((match) => text(match[1] ?? '').trim());
    const tenths = (chip: string) =>
      Math.round(Number(/[\d.,]+$/u.exec(chip)?.[0].replace(',', '.')) * 10);

    expect(chips).toContain(air);
    expect(chips.at(-1)).toBe(lost);
    const parts = chips.slice(0, -1).reduce((sum, chip) => sum + tenths(chip), 0);
    expect(parts).toBe(730);
    expect(parts + tenths(chips.at(-1) ?? '')).toBe(1000);
  });

  it('gives the air chapter the same 3 points as the summary', async () => {
    const report = await report140('ro');

    expect(categoryPoints(report, 'air')).toBe(3);
    expect(text(airIndustryChapter(report)?.html ?? '')).toContain(
      'Aer: 5% din 100. Adresa aduce 3,0 puncte din 5.',
    );
  });
});

describe('report 140 PDF: pictures', () => {
  it('keeps the address pill 4 px above the bars it covers and links it to the address bar', async () => {
    const report = await report140('ro');
    const html = summaryChapter(report).html;
    const svg = /<svg class="fhist d"[\s\S]*?<\/svg>/u.exec(html)?.[0] ?? '';
    const pin = /class="mepin" transform="translate\(([\d.]+),([\d.]+)\)"/u.exec(svg);
    const pillX = Number(pin?.[1]);
    const pillBottom = Number(pin?.[2]) - 2;
    const bars = [
      ...svg.matchAll(/<rect class="hb" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/gu),
    ].map((m) => ({
      left: Number(m[1]),
      top: Number(m[2]),
      right: Number(m[1]) + Number(m[3]),
    }));
    const covered = bars.filter((bar) => bar.right > pillX - 44 && bar.left < pillX + 44);

    expect(covered.length).toBeGreaterThan(1);
    for (const bar of covered) expect(bar.top - pillBottom).toBeGreaterThanOrEqual(4);
    expect(svg).toContain('class="mepin-l"');
  });

  it('moves the hero map centre below the score card', async () => {
    const report = await report140('en');
    const hero = summaryChapter(report).maps.find((map) => map.id === 'map-hero');

    expect(hero?.padding).toEqual({ top: 170, right: 10, bottom: 6, left: 10 });
  });
});
