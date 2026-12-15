import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import type { CategoryKey } from '../../scoring/categories.ts';
import {
  reportInputSchema,
  toReportData,
  type ReportData,
  type ReportLocale,
} from '../report-data.ts';
import { summaryChapter } from './summary.ts';

type Park = NonNullable<ReportData['sections']['green']>['parks'][number];

const DIACONUL_CORESSI_SCORES: Partial<Record<CategoryKey, number>> = {
  green: 13,
  accessibility: 49,
  noise: 60,
};

async function exampleReport(locale: ReportLocale): Promise<ReportData> {
  const text = await readFile(new URL('../fixtures/example-report.json', import.meta.url), 'utf8');
  return toReportData(reportInputSchema.parse({ ...(JSON.parse(text) as object), locale }));
}

function scenario(
  report: ReportData,
  scores: Partial<Record<CategoryKey, number>>,
  parks: Park[] | null,
): ReportData {
  const categories = { ...report.categories };
  for (const [key, score] of Object.entries(scores) as [CategoryKey, number][]) {
    categories[key] = { ...categories[key], score };
  }
  const section = report.sections.green;
  if (!section) throw new Error('The example report has no green section');
  return {
    ...report,
    categories,
    sections: {
      ...report.sections,
      green: parks === null ? null : { ...section, distance_method: 'pedestrian_routing', parks },
    },
  };
}

function park(name: string | null, walk_m: number): Park {
  return {
    id: name ?? 'unnamed',
    name,
    area_ha: 0.22,
    amenities: [],
    walk_m,
    center: [24.15, 45.79],
  };
}

const TITEICA = park('Parcul Gheorghe Țițeica', 5);

function parts(html: string) {
  return {
    lead: /<p class="lead">(.*?)<\/p>/u.exec(html)?.[1] ?? '',
    headline: /<div class="sx-head">.*?<h2>(.*?)<\/h2>/u.exec(html)?.[1] ?? '',
    rest: html.replace(/<p class="lead">.*?<\/p>/u, '').replace(/<h2>.*?<\/h2>/u, ''),
  };
}

describe('summaryChapter', () => {
  it.each([
    [
      'ro',
      'Punctul slab e transportul public. În zonă e puțin verde în total, dar ai Parcul Gheorghe Țițeica la 1 min pe jos.',
      ', cu un singur punct slab: <span class="hl">transportul public</span>',
      'spațiile verzi</span>',
    ],
    [
      'en',
      'Its weak point is public transport. There is little green space in the area overall, but Parcul Gheorghe Țițeica is 1 min away on foot.',
      ', with a single weak point: <span class="hl">public transport</span>',
      'green space</span>',
    ],
  ] as const)(
    'does not call green spaces weak next to a park in report #106 (%s)',
    async (locale, lead, headline, greenWeak) => {
      const report = scenario(await exampleReport(locale), DIACONUL_CORESSI_SCORES, [TITEICA]);
      const html = summaryChapter(report).html;

      expect(parts(html).lead).toContain(lead);
      expect(parts(html).headline).toContain(headline);
      expect(html).not.toContain(greenWeak);
    },
  );

  it('keeps every score and the attention list of report #106 unchanged', async () => {
    const base = await exampleReport('ro');
    const nearby = summaryChapter(scenario(base, DIACONUL_CORESSI_SCORES, [TITEICA])).html;
    const far = summaryChapter(
      scenario(base, DIACONUL_CORESSI_SCORES, [park('Parcul Gheorghe Țițeica', 1053)]),
    ).html;

    expect(parts(nearby).rest).toBe(parts(far).rest);
    expect(parts(far).headline).toContain('<span class="hl">spațiile verzi</span>');
  });

  it.each([
    [
      'ro',
      'Niciunul dintre scorurile disponibile nu e slab',
      'ai Parcul Gheorghe Țițeica la 1 min',
    ],
    ['en', 'None of the available scores are low', 'Parcul Gheorghe Țițeica is 1 min away'],
  ] as const)(
    'leaves no weak point when green spaces were the only one, in %s',
    async (locale, noneWeak, green) => {
      const report = scenario(await exampleReport(locale), { green: 13, noise: 60 }, [TITEICA]);
      const { lead, headline } = parts(summaryChapter(report).html);

      expect(lead).toContain(green);
      expect(lead).not.toContain(noneWeak);
      expect(headline).not.toContain('class="hl"');
    },
  );

  it('keeps green spaces as the weak point when the nearest park is 301 m away', async () => {
    const report = scenario(await exampleReport('ro'), { green: 13 }, [park('Parcul Mic', 301)]);
    const { lead, headline } = parts(summaryChapter(report).html);

    expect(lead).toContain('Punctul slab e spațiile verzi.');
    expect(lead).not.toContain('puțin verde');
    expect(headline).toContain('<span class="hl">spațiile verzi</span>');
  });

  it('names the lower score without the green sentence when green spaces are not the lowest', async () => {
    const report = scenario(await exampleReport('ro'), { green: 40, noise: 30 }, [TITEICA]);
    const { lead, headline } = parts(summaryChapter(report).html);

    expect(lead).toContain('Punctul slab e zgomotul.');
    expect(lead).not.toContain('puțin verde');
    expect(headline).toContain('<span class="hl">zgomotul</span>');
  });

  it('names an unnamed, estimated nearby park', async () => {
    const base = await exampleReport('ro');
    const report = scenario(base, { green: 13 }, [park(null, 240)]);
    const green = report.sections.green;
    if (!green) throw new Error('no green section');
    const estimated = {
      ...report,
      sections: { ...report.sections, green: { ...green, distance_method: 'straight_line' } },
    };

    expect(parts(summaryChapter(estimated).html).lead).toContain(
      'dar ai un spațiu verde fără nume la circa 3 min pe jos.',
    );
  });

  it('keeps the old weak point without green data', async () => {
    const report = scenario(await exampleReport('ro'), { green: 13 }, null);
    const { lead } = parts(summaryChapter(report).html);

    expect(lead).toContain('Punctul slab e spațiile verzi.');
  });

  it.each([
    [
      'ro',
      '<b>38%</b> din oraș are un scor mai mic',
      'doar <b>sub 1%</b> din oraș are 75+',
      'Zonele cu mai multe clădiri cântăresc mai mult.',
    ],
    [
      'en',
      '<b>38%</b> of the city scores lower',
      'only <b>under 1%</b> of the city scores 75+',
      'Areas with more buildings count for more.',
    ],
  ] as const)(
    'states the area card in shares of the built-up city (%s)',
    async (locale, lower, atLeast, hint) => {
      const example = await exampleReport(locale);
      const histogram = Array.from({ length: 20 }, (_, bin) =>
        bin === 4 ? 99.6 : bin === 15 ? 0.4 : 0,
      );
      const report: ReportData = {
        ...example,
        zone: { ...example.zone, percentile: 38, histogram, histogram_unit: 'built_area_pct' },
        categories: Object.fromEntries(
          Object.entries(example.categories).map(([key, summary]) => [
            key,
            { ...summary, histogram_unit: 'built_area_pct' },
          ]),
        ) as ReportData['categories'],
      };
      const html = summaryChapter(report).html;

      expect(html).toContain(lower);
      expect(html).toContain(atLeast);
      expect(html).toContain(hint);
      expect(html).toMatch(
        locale === 'ro' ? /Mai bine decât \d+% din [^z]/u : /Better than \d+% of [^a]/u,
      );
      expect(html).not.toContain('din zone');
      expect(html).not.toContain('of areas');
    },
  );

  it.each([
    [
      'ro',
      0.7,
      '<b>sub 1%</b> din oraș are un scor mai mic',
      'doar <b>sub 1%</b> din oraș are 75+',
    ],
    [
      'en',
      0.7,
      '<b>under 1%</b> of the city scores lower',
      'only <b>under 1%</b> of the city scores 75+',
    ],
    ['ro', 1, '<b>1%</b> din oraș are un scor mai mic', 'doar <b>1%</b> din oraș are 75+'],
    ['en', 1, '<b>1%</b> of the city scores lower', 'only <b>1%</b> of the city scores 75+'],
    ['ro', 0, '<b>0%</b> din oraș are un scor mai mic', 'doar <b>0%</b> din oraș are 75+'],
    ['en', 0, '<b>0%</b> of the city scores lower', 'only <b>0%</b> of the city scores 75+'],
  ] as const)(
    'reads the 1%% threshold before rounding (%s, %d)',
    async (locale, share, lower, atLeast) => {
      const example = await exampleReport(locale);
      const histogram = Array.from({ length: 20 }, (_, bin) =>
        bin === 4 ? 100 - share : bin === 15 ? share : 0,
      );
      const html = summaryChapter({
        ...example,
        zone: { ...example.zone, percentile: share, histogram, histogram_unit: 'built_area_pct' },
      }).html;

      expect(html).toContain(lower);
      expect(html).toContain(atLeast);
    },
  );

  it.each(['ro', 'en'] as const)(
    'uses the same eligible area for bars and the whole 85+ tail in %s',
    async (locale) => {
      const example = await exampleReport(locale);
      const under = locale === 'ro' ? 'sub 1%' : 'under 1%';
      const cases = [
        { low: 99.1, high: 1, expected: under },
        { low: 74.6, high: 25.5, expected: '25%' },
        { low: 98.8, high: 1, expected: '1%' },
        { low: 99, high: 1, expected: under, part: 99n },
        { low: 99, high: 1, expected: '1%', part: 100n },
        { low: 100, high: 0, expected: '0%', part: 0n },
        { low: 100, high: 0, expected: under, part: 1n },
        { low: 97.5, high: 2.5, expected: '3%', part: 250n },
      ];
      for (const { low, high, part, expected } of cases) {
        const histogram = Array.from({ length: 20 }, (_, i) =>
          i === 8 ? low : i === 17 ? high : 0,
        );
        const weights =
          part === undefined
            ? undefined
            : Array.from({ length: 20 }, (_, i) =>
                String(i === 8 ? 10000n - part : i === 17 ? part : 0n),
              );

        const html = summaryChapter({
          ...example,
          zone: {
            ...example.zone,
            score: 87,
            percentile: 0.99,
            histogram,
            histogram_unit: 'built_area_pct',
            histogram_weights: weights,
          },
        }).html;
        expect(html).toContain(
          locale === 'ro'
            ? `<b>${under}</b> din oraș are un scor mai mic`
            : `<b>${under}</b> of the city scores lower`,
        );
        expect(html).toContain(
          locale === 'ro'
            ? `doar <b>${expected}</b> din oraș are 85+`
            : `only <b>${expected}</b> of the city scores 85+`,
        );
      }
    },
  );

  it('preserves exact weights when reading a report for the PDF', async () => {
    const text = await readFile(
      new URL('../fixtures/example-report.json', import.meta.url),
      'utf8',
    );
    const input = reportInputSchema.parse(JSON.parse(text));
    const weights = Array.from({ length: 20 }, (_, i) =>
      i === 0 ? '120000012345678901' : i === 15 ? '1' : '0',
    );
    for (const summary of [input.result.zone, input.result.categories.accessibility]) {
      summary.histogram_unit = 'built_area_pct';
      summary.histogram_weights = weights;
    }
    const report = toReportData(reportInputSchema.parse(input));
    expect(report.zone.histogram_weights).toEqual(weights);
    expect(report.categories.accessibility.histogram_weights).toEqual(weights);
  });

  it('labels a three-digit healthcare score by its percentile', async () => {
    const report = await exampleReport('en');
    const health = {
      ...report.categories.health,
      score: 100,
      city_avg: 48,
      city_min: 0,
      city_max: 100,
      percentile: 99.4,
      histogram: [1, 1],
    };
    const html = summaryChapter({ ...report, categories: { ...report.categories, health } }).html;
    expect(html).toContain(
      '<b class="num">100</b></span></span><span class="dl up">among the best</span>',
    );
  });

  const oneAtTheTop: [number, number][] = [
    [2, 0.2],
    [4, 82.9],
    [10, 15.9],
    [15, 1],
  ];
  const almostAllAtTheTop: [number, number][] = [
    [2, 0.1],
    [15, 33.3],
    [16, 33.3],
    [17, 33.3],
  ];

  it.each([
    ['ro', oneAtTheTop, 'doar <b>1%</b> din oraș are 75+'],
    ['en', oneAtTheTop, 'only <b>1%</b> of the city scores 75+'],
    ['ro', almostAllAtTheTop, 'doar <b>100%</b> din oraș are 75+'],
    ['en', almostAllAtTheTop, 'only <b>100%</b> of the city scores 75+'],
  ] as const)(
    'adds the one-decimal bars in tenths before the threshold (%s)',
    async (locale, entries, atLeast) => {
      const example = await exampleReport(locale);
      const bars = new Map(entries);
      const histogram = Array.from({ length: 20 }, (_, bin) => bars.get(bin) ?? 0);
      const html = summaryChapter({
        ...example,
        zone: { ...example.zone, percentile: 99, histogram, histogram_unit: 'built_area_pct' },
      }).html;

      expect(html).toContain(atLeast);
      expect(html).not.toContain(locale === 'ro' ? 'sub 1%' : 'under 1%');
    },
  );

  it('keeps the area card of a report frozen before the weighting in counted areas', async () => {
    const html = summaryChapter(await exampleReport('ro')).html;

    expect(html).toContain('<b>98%</b> din zone au un scor mai mic');
    expect(html).toContain('<b>12</b> zone din 983 au 75+');
    expect(html).toContain('Fiecare coloană e un grup de zone cu scoruri apropiate.');
    expect(html).toMatch(/Mai bine decât \d+% din zonele din /u);
  });
});

describe('summaryChapter city position', () => {
  function withZone(report: ReportData, zone: Partial<ReportData['zone']>): ReportData {
    return { ...report, zone: { ...report.zone, ...zone } };
  }

  function coverCard(html: string): string {
    return /<div class="zt">(.*?)<\/div>/u.exec(html)?.[1] ?? '';
  }

  function summaryLead(html: string): string {
    return /<div class="sx-head">.*?<p class="lead">(.*?)<\/p>/u.exec(html)?.[1] ?? '';
  }

  it.each([
    [
      'ro',
      'built_area_pct',
      'Mai bine decât 54% din Timișoara',
      'Media orașului 43.',
      'Zona primește 40 din 100.',
    ],
    [
      'en',
      'built_area_pct',
      'Better than 54% of Timișoara',
      'City average: 43.',
      'The area scores 40 out of 100.',
    ],
    [
      'ro',
      undefined,
      'Mai bine decât 54% din zonele din Timișoara',
      'Media orașului 43.',
      'Zona primește 40 din 100.',
    ],
    [
      'en',
      undefined,
      'Better than 54% of the areas in Timișoara',
      'City average: 43.',
      'The area scores 40 out of 100.',
    ],
  ] as const)(
    'puts only the percentile verdict on the %s cover and in the summary (%s)',
    async (locale, unit, line, note, lead) => {
      const report = withZone(await exampleReport(locale), {
        score: 40,
        city_avg: 43,
        percentile: 54.2,
        histogram_unit: unit,
      });
      const html = summaryChapter(report).html;

      expect(coverCard(html)).toContain(`<span class="pos">${line}</span>`);
      expect(coverCard(html)).toContain(`<small>${note}`);
      expect(summaryLead(html)).toContain(`${lead} ${line}.`);
      expect(summaryLead(html)).not.toMatch(/față de|compared with/u);
      expect(html).not.toMatch(/(Peste|Sub|La) media din|(Above|Below|At) the .* average/u);
    },
  );

  it.each([
    ['ro', 99.4, 'Printre cele mai bune zone din Timișoara'],
    ['ro', 0.4, 'Printre cele mai slabe zone din Timișoara'],
    ['en', 99.4, 'Among the best areas in Timișoara'],
    ['en', 0.4, 'Among the weakest areas in Timișoara'],
  ] as const)('names the %s extreme for percentile %d', async (locale, percentile, line) => {
    const html = summaryChapter(withZone(await exampleReport(locale), { percentile })).html;

    expect(coverCard(html)).toContain(`<span class="pos">${line}</span>`);
  });

  it('drops the position line without a percentile or in a flat city', async () => {
    const report = await exampleReport('ro');
    const none = summaryChapter(withZone(report, { percentile: null })).html;
    const flat = summaryChapter(withZone(report, { city_min: 46, city_max: 46, score: 46 })).html;

    expect(coverCard(none)).not.toContain('class="pos"');
    expect(coverCard(flat)).not.toContain('class="pos"');
    expect(coverCard(flat)).toContain('<small>Media orașului 46.');
  });
});

describe('summaryChapter percentile-only highlights', () => {
  const REPORT_148: Record<CategoryKey, [number, number, number, number]> = {
    air: [99, 99, 27, 5],
    green: [49, 50, 52, 10],
    noise: [77, 68, 61, 12],
    health: [81, 70, 54, 7],
    safety: [65, 72, 50, 15],
    industry: [75, 86, 14, 5],
    education: [92, 82, 48, 8],
    accessibility: [85, 83, 43, 20],
    fifteen_minute: [91, 75, 58, 18],
  };

  async function report148(locale: ReportLocale): Promise<ReportData> {
    const report = await exampleReport(locale);
    const categories = { ...report.categories };
    for (const [key, [score, average, percentile, weight]] of Object.entries(REPORT_148) as [
      CategoryKey,
      [number, number, number, number],
    ][]) {
      categories[key] = {
        ...categories[key],
        score,
        city_avg: average,
        percentile,
        weight,
        city_min: 0,
        city_max: 100,
        histogram: [1, 1],
        histogram_unit: 'built_area_pct',
        histogram_weights: undefined,
      };
    }
    return {
      ...report,
      city: { ...report.city, name: 'Sibiu' },
      zone: { ...report.zone, score: 79, city_avg: 75, percentile: 51 },
      categories,
      sections: { ...report.sections, green: null },
    };
  }

  function group(html: string, tone: 'g' | 'b'): { title: string; text: string }[] {
    const block =
      html
        .split('<div class="sC-lab ')
        .find((part) => part.startsWith(`${tone}"`))
        ?.split('</article>')[0] ?? '';
    return [...block.matchAll(/<b class="t">(.*?)<\/b><span class="d">(.*?)<\/span>/gu)].map(
      ([, title = '', text = '']) => ({ title, text }),
    );
  }

  it.each([
    [
      'ro',
      [
        'Zgomot: în jumătatea mai bună a orașului',
        '15 minute: în jumătatea mai bună a orașului',
        'Sănătate: în jumătatea mai bună a orașului',
      ],
      ['Industrie: în jumătatea mai slabă a orașului'],
      'Mai bine decât 14% din Sibiu.',
    ],
    [
      'en',
      [
        'Noise: in the better half of the city',
        '15-minute city: in the better half of the city',
        'Healthcare: in the better half of the city',
      ],
      ['Industry: in the weaker half of the city'],
      'Better than 14% of Sibiu.',
    ],
  ] as const)(
    'picks the cards of report #148 by percentile in %s',
    async (locale, good, watch, industry) => {
      const html = summaryChapter(await report148(locale)).html;

      expect(group(html, 'g').map(({ title }) => title)).toEqual(good);
      expect(group(html, 'b')).toEqual([{ title: watch[0], text: industry }]);
      expect(JSON.stringify([...group(html, 'g'), ...group(html, 'b')])).not.toMatch(
        /media|average/iu,
      );
    },
  );

  it('praises the two best percentiles in the cover lead', async () => {
    const html = summaryChapter(await report148('ro')).html;

    expect(html).toContain('Zona stă cel mai bine la zgomot și 15 minute.');
  });

  it('uses the neutral area lead when no category reaches the 50th percentile', async () => {
    const report = await report148('ro');
    const low = Object.fromEntries(
      Object.entries(report.categories).map(([key, value]) => [key, { ...value, percentile: 20 }]),
    ) as ReportData['categories'];
    const html = summaryChapter({ ...report, categories: low }).html;

    expect(html).toContain('Scorurile descriu zona din jurul adresei.');
    expect(html).not.toContain('class="sC-lab g"');
  });

  it('labels every score row by percentile and drops the area difference line', async () => {
    const html = summaryChapter(await report148('ro')).html;

    expect(html).toContain('<span class="dl up">mai bine decât 61%</span>');
    expect(html).toContain('<span class="dl dn">mai bine decât 14%</span>');
    expect(html).not.toMatch(/față de (oraș|media)/u);
  });
});
