import { screen } from '@testing-library/react';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { signedInAs } from '@/test/factories/auth';
import {
  CORESSI_PARKS,
  FREIDORF_REPORT_RESULT,
  buildCoressiResult,
  buildReportRow,
} from '@/test/factories/smart-check-report';
import { SEEDED_REPORT } from '@/test/msw/handlers/smart-check';
import { renderAppRoute, renderWithProviders } from '@/test/render';
import { parseReportResult } from '../../../report.utils';
import { GreenChapter } from './green-chapter';

const walkCases = [
  { scenario: 'longer estimate', routedMinutes: 4, secondMinutes: 10, estimated: true },
  { scenario: 'shorter estimate', routedMinutes: 10, secondMinutes: 8, estimated: true },
  { scenario: 'all routed', routedMinutes: 4, secondMinutes: 10, estimated: false },
];

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

describe('GreenChapter', { timeout: 20_000 }, () => {
  it.each([
    { locale: 'ro', smallMinHa: 0.5, copy: ro, key: 'included' },
    { locale: 'ro', smallMinHa: 0.2, copy: ro, key: 'includedSmallParks' },
    { locale: 'en', smallMinHa: 0.5, copy: en, key: 'included' },
    { locale: 'en', smallMinHa: 0.2, copy: en, key: 'includedSmallParks' },
  ] as const)(
    'says what the score takes into account with a $smallMinHa ha small park threshold in $locale',
    async ({ locale, smallMinHa, copy, key }) => {
      const raw = buildCoressiResult();
      const green = raw.green as { thresholds: Record<string, number> };
      const result = parseReportResult({
        ...raw,
        green: { ...green, thresholds: { ...green.thresholds, small_min_ha: smallMinHa } },
      });
      if (!result) throw new Error('fixture is not a report result');
      const plain = (text: string) => text.replace(/<\/?strong>/g, '');
      const other = key === 'included' ? 'includedSmallParks' : 'included';
      const hasText = (text: string) => (_: string, element: Element | null) =>
        element?.textContent === plain(text);

      await renderWithProviders(
        <GreenChapter
          report={{ ...buildReportRow(), status: 'ready', result }}
          onOpenChapter={vi.fn()}
        />,
        { locale },
      );

      expect(
        await screen.findAllByText(hasText(copy.report.chapters.green.score[key])),
      ).not.toHaveLength(0);
      expect(screen.queryAllByText(hasText(copy.report.chapters.green.score[other]))).toHaveLength(
        0,
      );
    },
  );

  it('lists the nearby and large parks and highlights the one that is pressed', async () => {
    const { user } = await renderAppRoute(`/check/result/${SEEDED_REPORT.id}?chapter=green`, {
      auth: signedInAs(),
    });

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Cel mai aproape parc: Piața Petőfi Sándor, la 2 min pe jos',
      }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: /Piața Petőfi Sándor/ })).toBeVisible();
    const parks = screen.getAllByRole('button', {
      name: new RegExp(ro.report.chapters.green.parks.unnamed),
    });
    const [first, second] = parks;
    if (!first || !second) throw new Error('expected two parks');
    expect(first).toHaveAttribute('aria-pressed', 'false');

    await user.click(first);

    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(second).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the score card and the sources', async () => {
    await renderAppRoute(`/check/result/${SEEDED_REPORT.id}?chapter=green`, {
      auth: signedInAs(),
    });

    expect(
      (await screen.findAllByText(ro.report.chapters.green.sources.title)).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Tu · 32/)).toBeInTheDocument();
  });

  it.each([
    {
      locale: 'ro',
      headline: 'Cel mai aproape parc: Parcul Gheorghe Țițeica, la 1 min pe jos',
      share: '0,6% din suprafața pe 500 m e spațiu verde, față de 4,6% media orașului.',
      eyebrow: /Spații verzi · 13 \/ 100/,
      titeica: ['0,2', '1 min pe jos', 'Loc de joacă'],
    },
    {
      locale: 'en',
      headline: 'Nearest park: Parcul Gheorghe Țițeica, 1 min on foot',
      share: en.report.chapters.green.share
        .replace('{{share}}', '0.6')
        .replace('{{radius}}', '500')
        .replace('{{average}}', '4.6'),
      eyebrow: /13 \/ 100/,
      titeica: ['0.2', '1 min on foot', 'Playground'],
    },
  ] as const)(
    'names the park next to the address and lists it with the large parks in $locale',
    async ({ locale, headline, share, eyebrow, titeica }) => {
      const result = parseReportResult(buildCoressiResult());
      if (!result) throw new Error('fixture is not a report result');

      await renderWithProviders(
        <GreenChapter
          report={{ ...buildReportRow(), status: 'ready', result }}
          onOpenChapter={vi.fn()}
        />,
        { locale },
      );

      expect(await screen.findByRole('heading', { level: 2, name: headline })).toBeVisible();
      const list = screen.getAllByRole('button', { pressed: false });
      expect(list.map((button) => button.textContent)).toEqual([
        expect.stringContaining('Parcul Gheorghe Țițeica'),
        expect.stringContaining('Parcul Tineretului'),
        expect.stringContaining('Parcul Cetății / Promenada'),
      ]);
      for (const text of titeica) {
        expect(list[0]).toHaveTextContent(text);
      }
      expect(list[1]).toHaveTextContent('10');
      expect(list[2]).toHaveTextContent('14');
      expect(screen.queryByText(/Parcul Policlinicii/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Parcul Vasile Aaron/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Parcul Muzeului/)).not.toBeInTheDocument();
      expect(screen.getByText(share, { exact: false })).toBeInTheDocument();
      expect(screen.getByText(eyebrow)).toBeInTheDocument();
    },
  );

  it.each([
    {
      locale: 'ro',
      headline: 'Cel mai aproape parc: un spațiu verde fără nume, la circa 3 min pe jos',
    },
    { locale: 'en', headline: 'Nearest park: an unnamed green space, about 3 min on foot' },
  ] as const)(
    'names an unnamed nearby park with an estimated walk in $locale',
    async ({ locale, headline }) => {
      const result = parseReportResult(
        buildCoressiResult({
          distanceMethod: 'straight_line',
          parks: CORESSI_PARKS.map(({ id, name, area_ha, amenities, center, walk_m }, index) => ({
            id,
            name: index === 0 ? null : name,
            area_ha,
            amenities,
            center,
            walk_m: index === 0 ? 240 : walk_m,
          })),
        }),
      );
      if (!result) throw new Error('fixture is not a report result');

      await renderWithProviders(
        <GreenChapter
          report={{ ...buildReportRow(), status: 'ready', result }}
          onOpenChapter={vi.fn()}
        />,
        { locale },
      );

      expect(await screen.findByRole('heading', { level: 2, name: headline })).toBeVisible();
    },
  );

  it('keeps the large-park headline when the nearest park is 301 m away', async () => {
    const [titeica, ...others] = CORESSI_PARKS;
    if (!titeica) throw new Error('fixture has no nearby park');
    const result = parseReportResult(
      buildCoressiResult({ parks: [{ ...titeica, walk_m: 301, walk_seconds: 230 }, ...others] }),
    );
    if (!result) throw new Error('fixture is not a report result');

    await renderWithProviders(
      <GreenChapter
        report={{ ...buildReportRow(), status: 'ready', result }}
        onOpenChapter={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: /2 parcuri mari, la cel mult 14 min/ }),
    ).toBeVisible();
    expect(screen.queryByText(/Parcul Gheorghe Țițeica/)).not.toBeInTheDocument();
  });

  it('writes whole green shares without a decimal', async () => {
    const raw = buildCoressiResult();
    const result = parseReportResult({
      ...raw,
      green: {
        ...(raw.green as Record<string, unknown>),
        share: { '500': 0.12 },
        city_avg_share_near: 0.05,
      },
    });
    if (!result) throw new Error('fixture is not a report result');

    await renderWithProviders(
      <GreenChapter
        report={{ ...buildReportRow(), status: 'ready', result }}
        onOpenChapter={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(
        '12% din suprafața pe 500 m e spațiu verde, față de 5% media orașului.',
        { exact: false },
      ),
    ).toBeInTheDocument();
  });

  it('keeps the no-parks conclusion when green data is available but no park was found', async () => {
    const result = parseReportResult(FREIDORF_REPORT_RESULT);
    if (!result?.sections.green) throw new Error('The Freidorf fixture has no green section');
    result.sections.green.parks = [];

    await renderWithProviders(
      <GreenChapter
        report={{ ...buildReportRow(), status: 'ready', result }}
        onOpenChapter={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('heading', { name: ro.report.chapters.green.headlineNone }),
    ).toBeVisible();
    expect(screen.queryByText(ro.report.chapters.green.noData)).not.toBeInTheDocument();
  });

  it.each(
    (
      [
        {
          locale: 'ro',
          labels: ro.report.chapters.green.parks,
          exactHeadline: ro.report.chapters.green.headline_few,
          estimatedHeadline: ro.report.chapters.green.headlineApprox_few,
        },
        {
          locale: 'en',
          labels: en.report.chapters.green.parks,
          exactHeadline: en.report.chapters.green.headline_other,
          estimatedHeadline: en.report.chapters.green.headlineApprox_other,
        },
      ] as const
    ).flatMap((language) => walkCases.map((walkCase) => ({ ...language, ...walkCase }))),
  )(
    'labels the Green walk and headline for $scenario in $locale',
    async ({
      locale,
      labels,
      exactHeadline,
      estimatedHeadline,
      routedMinutes,
      secondMinutes,
      estimated,
    }) => {
      const result = parseReportResult(SEEDED_REPORT.result);
      const section = result?.sections.green;
      const park = section?.parks[0];
      if (!result || !section || !park) throw new Error('fixture has no green park');
      const routed = {
        ...park,
        name: 'Routed park',
        area_ha: 2,
        walk_m: 1200,
        walk_seconds: routedMinutes * 60,
      };
      const second = {
        ...park,
        id: 'second',
        name: 'Second park',
        area_ha: 2,
        walk_m: secondMinutes * 80,
        walk_seconds: estimated ? undefined : secondMinutes * 60,
      };
      result.sections.green = {
        ...section,
        distance_method: 'pedestrian_routing',
        parks: [routed, second],
      };

      await renderWithProviders(
        <GreenChapter
          report={{ ...SEEDED_REPORT, status: 'ready', result }}
          onOpenChapter={vi.fn()}
        />,
        { locale },
      );

      const routedCard = await screen.findByRole('button', { name: /Routed park/ });
      const secondCard = screen.getByRole('button', { name: /Second park/ });
      expect(routedCard).toHaveTextContent(
        labels.walk.replace('{{minutes}}', String(routedMinutes)),
      );
      expect(routedCard).not.toHaveTextContent(
        labels.walkApprox.replace('{{minutes}}', String(routedMinutes)),
      );
      expect(secondCard).toHaveTextContent(
        (estimated ? labels.walkApprox : labels.walk).replace('{{minutes}}', String(secondMinutes)),
      );
      const headline = estimated ? estimatedHeadline : exactHeadline;
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
        headline.replace('{{count}}', '2').replace('{{minutes}}', '10'),
      );
    },
  );
});
