import { screen, within } from '@testing-library/react';
import {
  buildZoneHistogramResult,
  FREIDORF_REPORT_RESULT,
} from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import { scoredCategories } from '../../../report-summary.utils';
import { parseReportResult } from '../../../report.utils';
import { ZoneFormationCard } from './zone-formation-card';

const TITLES = {
  ro: 'Unde se află zona față de tot orașul',
  en: 'Where the area stands in the whole city',
};

async function renderCard(raw: Record<string, unknown>, locale: 'ro' | 'en') {
  const result = parseReportResult(raw);
  if (!result) throw new Error('The zone fixture no longer parses');
  await renderWithProviders(
    <ZoneFormationCard result={result} scored={scoredCategories(result)} onOpenChapter={vi.fn()} />,
    { locale },
  );
  const card = within(await screen.findByRole('region', { name: TITLES[locale] }));
  const [list] = card.getAllByRole('list');
  const [histogram] = card.getAllByRole('img');
  if (!list || !histogram) throw new Error('The zone card lost its facts or histogram');
  const facts = within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent);
  const bars = (pattern: RegExp) => within(histogram).getAllByText(pattern);
  return { card, facts, histogram, bars };
}

describe('ZoneFormationCard', () => {
  describe('built-up area histogram', () => {
    it.each([
      {
        locale: 'ro',
        facts: [
          '−1 față de media orașului',
          '41% din oraș are un scor mai mic',
          'doar 65% din oraș are 45+',
        ],
        label: 'Distribuția scorului în Timișoara, după suprafața construită',
        hint: 'Cât din oraș are fiecare scor. Zonele cu mai multe clădiri cântăresc mai mult.',
        bar: /din oraș, cu scor între/u,
        bars: [
          '0% din oraș, cu scor între 0 și 4',
          '10% din oraș, cu scor între 45 și 49',
          'sub 1% din oraș, cu scor între 80 și 84',
        ],
      },
      {
        locale: 'en',
        facts: [
          '−1 below the city average',
          '41% of the city scores lower',
          'only 65% of the city scores 45+',
        ],
        label: 'Score distribution across Timișoara, by built-up area',
        hint: 'Share of the city at each score, by built-up area.',
        bar: /of the city scoring/u,
        bars: [
          '0% of the city scoring 0 to 4',
          '10% of the city scoring 45 to 49',
          'under 1% of the city scoring 80 to 84',
        ],
      },
    ] as const)(
      'uses the weighted percentile and built-up shares in $locale',
      async ({ locale, facts, label, hint, bar, bars }) => {
        const view = await renderCard(buildZoneHistogramResult(), locale);

        expect(view.facts).toEqual(facts);
        expect(view.histogram).toHaveAccessibleName(label);
        expect(view.card.getByText(hint)).toBeInTheDocument();
        const titles = view.bars(bar).map((title) => title.textContent);
        expect(titles).toHaveLength(20);
        expect([titles[0], titles[9], titles[16]]).toEqual(bars);
      },
    );

    it('says under 1% when almost nothing in the city scores as high', async () => {
      const view = await renderCard(
        buildZoneHistogramResult({ score: 85, percentile: 99.8 }),
        'ro',
      );

      expect(view.facts).toContain('peste 99% din oraș are un scor mai mic');
      expect(view.facts).toContain('doar sub 1% din oraș are 85+');
    });

    it('says under 1% when almost nothing in the city scores lower', async () => {
      const view = await renderCard(buildZoneHistogramResult({ score: 3, percentile: 0.3 }), 'en');

      expect(view.facts).toContain('under 1% of the city scores lower');
      expect(view.facts).toContain('only 100% of the city scores 0+');
    });

    it('reads the 45+ share against the whole histogram when it does not add up to 100', async () => {
      const view = await renderCard(
        buildZoneHistogramResult({
          histogram: [0, 0, 0, 0, 0, 0, 0, 0, 20, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        }),
        'ro',
      );

      expect(view.facts).toContain('doar 60% din oraș are 45+');
    });

    it('shows only the city average when the histogram is empty', async () => {
      const view = await renderCard(
        buildZoneHistogramResult({ histogram: Array(20).fill(0) }),
        'ro',
      );

      expect(view.facts).toEqual(['−1 față de media orașului']);
    });

    it.each([
      {
        locale: 'ro',
        share: 0.7,
        lower: 'sub 1% din oraș are un scor mai mic',
        atLeast: 'doar sub 1% din oraș are 85+',
        bar: 'sub 1% din oraș, cu scor între 85 și 89',
      },
      {
        locale: 'ro',
        share: 1,
        lower: '1% din oraș are un scor mai mic',
        atLeast: 'doar 1% din oraș are 85+',
        bar: '1% din oraș, cu scor între 85 și 89',
      },
      {
        locale: 'en',
        share: 0.7,
        lower: 'under 1% of the city scores lower',
        atLeast: 'only under 1% of the city scores 85+',
        bar: 'under 1% of the city scoring 85 to 89',
      },
      {
        locale: 'en',
        share: 1,
        lower: '1% of the city scores lower',
        atLeast: 'only 1% of the city scores 85+',
        bar: '1% of the city scoring 85 to 89',
      },
    ] as const)(
      'applies the 1% threshold to the raw share $share in $locale',
      async ({ locale, share, lower, atLeast, bar }) => {
        const histogram = Array.from({ length: 20 }, (_, index) =>
          index === 8 ? 100 - share : index === 17 ? share : 0,
        );
        const view = await renderCard(
          buildZoneHistogramResult({ score: 85, percentile: share, histogram }),
          locale,
        );

        expect(view.facts).toContain(lower);
        expect(view.facts).toContain(atLeast);
        expect(view.bars(/%/u)[17]).toHaveTextContent(bar);
      },
    );

    it.each([
      { locale: 'ro', score: 85, atLeast: 'doar 1% din oraș are 85+' },
      { locale: 'en', score: 85, atLeast: 'only 1% of the city scores 85+' },
      { locale: 'ro', score: 3, atLeast: 'doar 100% din oraș are 0+' },
      { locale: 'en', score: 3, atLeast: 'only 100% of the city scores 0+' },
    ] as const)(
      'adds the one-decimal bars in tenths before the threshold (score $score, $locale)',
      async ({ locale, score, atLeast }) => {
        const bars = new Map([
          [0, 0.2],
          [8, 82.9],
          [12, 15.9],
          [17, 1],
        ]);
        const histogram = Array.from({ length: 20 }, (_, index) => bars.get(index) ?? 0);
        const view = await renderCard(
          buildZoneHistogramResult({ score, percentile: 50, histogram }),
          locale,
        );

        expect(view.facts).toContain(atLeast);
      },
    );

    describe.each(['ro', 'en'] as const)('eligible area in %s', (locale) => {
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
      it.each(cases)(
        'uses the same area for the bar and 85+ ($low, $high, $part)',
        async ({ low, high, part, expected }) => {
          const histogram = Array.from({ length: 20 }, (_, i) =>
            i === 8 ? low : i === 17 ? high : 0,
          );
          const weights =
            part === undefined
              ? undefined
              : Array.from({ length: 20 }, (_, i) =>
                  String(i === 8 ? 10000n - part : i === 17 ? part : 0n),
                );

          const view = await renderCard(
            buildZoneHistogramResult({ score: 87, percentile: 0.99, histogram, weights }),
            locale,
          );
          expect(view.facts[1]?.startsWith(under)).toBe(true);
          expect(view.facts[2]).toBe(
            locale === 'ro'
              ? `doar ${expected} din oraș are 85+`
              : `only ${expected} of the city scores 85+`,
          );
          expect(view.bars(/%/u)[17]?.textContent.startsWith(expected + ' ')).toBe(true);
        },
      );
    });

    it.each([
      ['ro', '32% din oraș, cu scor între 95 și 100', 'doar 32% din oraș are 95+'],
      ['en', '32% of the city scoring 95 to 100', 'only 32% of the city scores 95+'],
    ] as const)('includes the maximum score in the last bin in %s', async (locale, title, fact) => {
      const histogram = Array.from({ length: 20 }, (_, i) =>
        i === 0 ? 67.8 : i === 19 ? 32.2 : 0,
      );
      const view = await renderCard(buildZoneHistogramResult({ score: 100, histogram }), locale);
      expect(view.facts).toContain(fact);
      expect(view.bars(/%/u)[19]).toHaveTextContent(title);
    });
    it('keeps an empty column at 0%', async () => {
      const view = await renderCard(buildZoneHistogramResult(), 'ro');

      expect(view.bars(/din oraș, cu scor între/u)[0]).toHaveTextContent(
        '0% din oraș, cu scor între 0 și 4',
      );
    });

    it('leaves out the lower share when the percentile is missing', async () => {
      const view = await renderCard(buildZoneHistogramResult({ percentile: null }), 'en');

      expect(view.facts).toEqual(['−1 below the city average', 'only 65% of the city scores 45+']);
    });
  });

  describe('area-count histogram', () => {
    it.each([
      { scenario: 'no unit', raw: FREIDORF_REPORT_RESULT },
      { scenario: 'the cells unit', raw: buildZoneHistogramResult({ unit: 'cells' }) },
    ])('keeps the area counts with $scenario', async ({ raw }) => {
      const view = await renderCard(raw, 'ro');

      expect(view.facts).toEqual([
        '−1 față de media orașului',
        '48% din zone au un scor mai mic',
        'doar 503 zone din 983 au 45+',
      ]);
      expect(view.histogram).toHaveAccessibleName(
        'Distribuția scorului în cele 983 zone din Timișoara',
      );
      expect(
        view.card.getByText('Fiecare coloană e un grup de zone cu scoruri apropiate.'),
      ).toBeInTheDocument();
      expect(view.bars(/zone cu scor între/u)[9]).toHaveTextContent(
        '97 zone cu scor între 45 și 49',
      );
    });

    it('keeps the English area counts', async () => {
      const view = await renderCard(FREIDORF_REPORT_RESULT, 'en');

      expect(view.facts).toEqual([
        '−1 below the city average',
        '48% of areas score lower',
        'only 503 of 983 areas score 45+',
      ]);
      expect(view.bars(/areas scoring/u)[9]).toHaveTextContent('97 areas scoring 45 to 49');
    });
  });
});
