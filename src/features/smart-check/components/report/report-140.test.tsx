import { screen, within } from '@testing-library/react';
import { buildReport140Result, buildReportRow } from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import type { ReadyReport } from '../../report.types';
import { scoredCategories } from '../../report-summary.utils';
import { parseReportResult } from '../../report.utils';
import { AccessibilityChapter } from './chapters/accessibility-chapter';
import { AirIndustryChapter } from './chapters/air-industry-chapter';
import { FifteenMinuteChapter } from './chapters/fifteen-minute-chapter';
import { ZoneFormationCard } from './summary/zone-formation-card';
import { ZoneHistogram } from './summary/zone-histogram';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

// Report no. 140 (Bd. Unirii 20, București): QA on v0.1.36 found these on the live report.

function report(categories: Record<string, Record<string, unknown>> = {}): ReadyReport {
  const result = parseReportResult(buildReport140Result(categories));
  if (!result) throw new Error('The report 140 fixture no longer parses');
  return { ...buildReportRow(), status: 'ready', result };
}

const STANDING = {
  ro: {
    best: 'Printre cele mai bune zone din oraș',
    worst: 'Printre cele mai slabe zone din oraș',
    bestLead: 'Transportul public de aici e printre cele mai bune din București.',
    worstLead: 'Transportul public de aici e printre cele mai slabe din București.',
    better: /Mai bine decât/,
    fifteenBest: 'Aici ai la îndemână mai mult decât aproape oriunde în București.',
    fifteenWorst: 'Aici ai la îndemână mai puțin decât aproape oriunde în București.',
  },
  en: {
    best: 'Among the best areas in the city',
    worst: 'Among the weakest areas in the city',
    bestLead: 'Public transport here is among the best in București.',
    worstLead: 'Public transport here is among the weakest in București.',
    better: /Better than/,
    fifteenBest: 'More is within reach here than almost anywhere in București.',
    fifteenWorst: 'Less is within reach here than almost anywhere in București.',
  },
} as const;

describe('report 140: accessibility standing', () => {
  it.each(['ro', 'en'] as const)(
    'calls percentile 100 among the best, never better than 100%%, in %s',
    async (locale) => {
      await renderWithProviders(
        <AccessibilityChapter report={report()} onOpenChapter={vi.fn()} />,
        { locale },
      );

      expect(await screen.findByText(STANDING[locale].best)).toBeInTheDocument();
      expect(screen.getByText(new RegExp(STANDING[locale].bestLead))).toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/100\s?%/);
      expect(screen.queryByText(STANDING[locale].better)).not.toBeInTheDocument();
    },
  );

  it.each([
    { locale: 'ro', percentile: 99, kind: 'best' },
    { locale: 'en', percentile: 99, kind: 'best' },
    { locale: 'ro', percentile: 1, kind: 'worst' },
    { locale: 'en', percentile: 1, kind: 'worst' },
  ] as const)(
    'words percentile $percentile as $kind in $locale',
    async ({ locale, percentile, kind }) => {
      await renderWithProviders(
        <AccessibilityChapter
          report={report({ accessibility: { percentile } })}
          onOpenChapter={vi.fn()}
        />,
        { locale },
      );

      expect(await screen.findByText(STANDING[locale][kind])).toBeInTheDocument();
      const lead = kind === 'best' ? STANDING[locale].bestLead : STANDING[locale].worstLead;
      expect(screen.getByText(new RegExp(lead))).toBeInTheDocument();
    },
  );

  it.each([
    { locale: 'ro', percentile: 98 },
    { locale: 'en', percentile: 2 },
  ] as const)('keeps the percent at $percentile in $locale', async ({ locale, percentile }) => {
    await renderWithProviders(
      <AccessibilityChapter
        report={report({ accessibility: { percentile } })}
        onOpenChapter={vi.fn()}
      />,
      { locale },
    );

    expect(await screen.findByText(STANDING[locale].better)).toHaveTextContent(`${percentile}%`);
  });

  it('keeps the old area-count wording between 2 and 98', async () => {
    await renderWithProviders(
      <AccessibilityChapter
        report={report({ accessibility: { percentile: 40, histogram_unit: 'cells' } })}
        onOpenChapter={vi.fn()}
      />,
    );

    expect(await screen.findByText(/Mai bine decât/)).toHaveTextContent('40% din zonele orașului');
  });
});

describe('report 140: 15-minute lead', () => {
  it.each([
    { locale: 'ro', percentile: 100, kind: 'fifteenBest' },
    { locale: 'en', percentile: 99, kind: 'fifteenBest' },
    { locale: 'ro', percentile: 1, kind: 'fifteenWorst' },
    { locale: 'en', percentile: 0, kind: 'fifteenWorst' },
  ] as const)('words percentile $percentile in $locale', async ({ locale, percentile, kind }) => {
    await renderWithProviders(
      <FifteenMinuteChapter
        report={report({ fifteen_minute: { percentile } })}
        onOpenChapter={vi.fn()}
      />,
      { locale },
    );

    expect(await screen.findByText(new RegExp(STANDING[locale][kind]))).toBeInTheDocument();
  });

  it('keeps the real 70% of report 140', async () => {
    await renderWithProviders(<FifteenMinuteChapter report={report()} onOpenChapter={vi.fn()} />);

    expect(
      await screen.findByText(/Aici ai mai multe la îndemână decât în 70% din București/),
    ).toBeInTheDocument();
  });
});

const FORMATION_TITLE = {
  ro: 'Din ce se adună cele 73 de puncte',
  en: 'How the 73 points add up',
};

async function formationChips(locale: 'ro' | 'en') {
  const { result } = report();
  await renderWithProviders(
    <ZoneFormationCard result={result} scored={scoredCategories(result)} onOpenChapter={vi.fn()} />,
    { locale },
  );
  await screen.findByRole('heading', { name: FORMATION_TITLE[locale] });
  const lists = screen.getAllByRole('list');
  const chips = lists[lists.length - 1];
  if (!chips) throw new Error('The formation chips moved');
  return within(chips)
    .getAllByRole('listitem')
    .map((item) => item.textContent);
}

const tenths = (text: string) =>
  Math.round(Number(/[\d,.]+$/.exec(text)?.[0].replace(',', '.')) * 10);

describe('report 140: where the points come from', () => {
  it.each([
    {
      locale: 'ro',
      expected: [
        'Accesibilitate16,0',
        '15 minute14,8',
        'Siguranță10,4',
        'Zgomot2,8',
        'Spații verzi7,2',
        'Educație7,8',
        'Sănătate6,5',
        'Aer3,0',
        'Industrie4,5',
        'pierdut27,0',
      ],
    },
    {
      locale: 'en',
      expected: [
        'Accessibility16.0',
        '15 minutes14.8',
        'Safety10.4',
        'Noise2.8',
        'Green spaces7.2',
        'Education7.8',
        'Health6.5',
        'Air3.0',
        'Industry4.5',
        'lost27.0',
      ],
    },
  ] as const)('adds up to 73.0 and 100.0 in $locale', async ({ locale, expected }) => {
    const chips = await formationChips(locale);

    expect(chips).toEqual(expected);
    const parts = chips.slice(0, -1).reduce((sum, chip) => sum + tenths(chip), 0);
    expect(parts).toBe(730);
    expect(parts + tenths(chips.at(-1) ?? '')).toBe(1000);
  });

  it.each(['ro', 'en'] as const)(
    'gives the air chapter the same 3 points as the card in %s',
    async (locale) => {
      await renderWithProviders(<AirIndustryChapter report={report()} onOpenChapter={vi.fn()} />, {
        locale,
      });

      const sentence =
        locale === 'ro'
          ? /Aer 5% din 100\. Adresa ta aduce 3 puncte din 5\./
          : /Air 5%.*\b3 points\b/;
      expect(
        await screen.findByText((_, element) =>
          element?.tagName === 'P' ? sentence.test(element.textContent) : false,
        ),
      ).toBeInTheDocument();
    },
  );
});

async function histogramGeometry(width: number) {
  const { zone } = report().result;
  await renderWithProviders(
    <ZoneHistogram
      histogram={zone.histogram}
      score={73}
      average={54}
      ownBin={14}
      width={width}
      height={width === 340 ? 152 : 190}
      label="histogram"
    />,
  );
  const svg = await screen.findByRole('img', { name: 'histogram' });
  // The chart is one SVG image; its bars and pill have no roles, so geometry is read directly.
  // eslint-disable-next-line testing-library/no-node-access -- reads SVG geometry, see above
  const pinGroup = [...svg.querySelectorAll('g[transform]')].find((g) =>
    g.textContent.includes('73'),
  );
  const match = /translate\(([-\d.]+),([-\d.]+)\)/.exec(pinGroup?.getAttribute('transform') ?? '');
  if (!match) throw new Error('No address pill');
  const pillX = Number(match[1]);
  const pillBottom = Number(match[2]) - 2;
  // eslint-disable-next-line testing-library/no-node-access -- reads SVG geometry, see above
  const bars = [...svg.querySelectorAll('rect')]
    // eslint-disable-next-line testing-library/no-node-access -- only bars carry a title
    .filter((rect) => rect.querySelector('title'))
    .map((rect) => ({
      left: Number(rect.getAttribute('x')),
      right: Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')),
      top: Number(rect.getAttribute('y')),
      height: Number(rect.getAttribute('height')),
    }));
  // eslint-disable-next-line testing-library/no-node-access -- reads SVG geometry, see above
  const connector = svg.querySelector('line.stroke-report-hero');
  return { pillX, pillBottom, bars, connector };
}

describe('report 140: address pill on the histogram', () => {
  it.each([640, 340])('stays 4 px clear of every bar it covers at %d px', async (width) => {
    const { pillX, pillBottom, bars, connector } = await histogramGeometry(width);
    const covered = bars.filter((bar) => bar.right > pillX - 48 && bar.left < pillX + 48);

    expect(covered.length).toBeGreaterThan(1);
    for (const bar of covered) expect(bar.top - pillBottom).toBeGreaterThanOrEqual(4);
    const tallest = Math.max(...bars.map((bar) => bar.height));
    expect(bars[13]?.height).toBe(tallest);
    expect(connector).not.toBeNull();
    expect(Number(connector?.getAttribute('y2'))).toBe(bars[14]?.top);
  });
});
