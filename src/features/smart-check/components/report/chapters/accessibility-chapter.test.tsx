import { screen, within } from '@testing-library/react';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { FREIDORF_REPORT_RESULT, buildReportRow } from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import type { ReadyReport } from '../../../report.types';
import { scoredCategories } from '../../../report-summary.utils';
import { parseReportResult } from '../../../report.utils';
import { AccessibilityChapter } from './accessibility-chapter';
import { ClosingMethod } from './closing/closing-method';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const copy = ro.report.chapters.accessibility;
const scoreEyebrow = copy.eyebrow
  .replace('{{score}}', '28')
  .replace('{{band}}', ro.report.bands.low);

function readyReport(raw = FREIDORF_REPORT_RESULT): ReadyReport {
  const row = buildReportRow();
  const result = parseReportResult(raw);
  if (!result) throw new Error('The Freidorf fixture no longer parses');
  return { ...row, status: 'ready', result };
}

describe('AccessibilityChapter', () => {
  it('opens with the stops and lines count in the title and the zone score', async () => {
    await renderWithProviders(
      <AccessibilityChapter report={readyReport()} onOpenChapter={vi.fn()} />,
    );

    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent(
      /4 stații la 5 minute pe jos și 3 linii/,
    );
    expect(screen.getByText(scoreEyebrow)).toBeInTheDocument();
    expect(screen.getByText(/Mai bine decât/)).toHaveTextContent('63%');
  });

  it('lists every destination with its minutes and marks the chosen one', async () => {
    const { user } = await renderWithProviders(
      <AccessibilityChapter report={readyReport()} onOpenChapter={vi.fn()} />,
    );

    const station = await screen.findByRole('button', { name: /Gara Timișoara Nord, 39 minute/ });
    expect(station).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getAllByRole('button', { name: /minute(, \S.*)?$/ })).toHaveLength(8);

    await user.click(station);
    expect(station).toHaveAttribute('aria-pressed', 'true');

    await user.click(station);
    expect(station).toHaveAttribute('aria-pressed', 'false');
  });

  it('changes the share of the city reached when another time is picked', async () => {
    const { user } = await renderWithProviders(
      <AccessibilityChapter report={readyReport()} onOpenChapter={vi.fn()} />,
    );

    const group = await screen.findByRole('radiogroup', {
      name: ro.report.chapters.accessibility.reach.timeLabel,
    });
    expect(within(group).getByRole('radio', { name: '30 min' })).toBeChecked();
    expect(screen.getByText('6%')).toBeInTheDocument();

    await user.click(within(group).getByRole('radio', { name: '45 min' }));
    expect(screen.getByText('14%')).toBeInTheDocument();
  });

  it('is available in English', async () => {
    await renderWithProviders(
      <AccessibilityChapter report={readyReport()} onOpenChapter={vi.fn()} />,
      { locale: 'en' },
    );

    expect(await screen.findByText(en.report.chapters.accessibility.badge)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Timișoara North Station, 39 minutes/ }),
    ).toBeInTheDocument();
  });

  it.each([
    { locale: 'ro', copy },
    { locale: 'en', copy: en.report.chapters.accessibility },
  ] as const)('switches to a road-only route in $locale', async ({ locale, copy: labels }) => {
    const report = readyReport();
    const section = report.result.sections.accessibility;
    if (!section) throw new Error('The Freidorf fixture has no accessibility section');
    const destination = section.destinations[0];
    if (!destination) throw new Error('The Freidorf fixture has no destination');
    section.destinations[0] = {
      ...destination,
      car_route: { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' },
    };
    const { user } = await renderWithProviders(
      <AccessibilityChapter report={report} onOpenChapter={vi.fn()} />,
      { locale },
    );

    const mode = await screen.findByRole('radiogroup', { name: labels.travelMode });
    const transit = within(mode).getByRole('radio', { name: labels.transitMode });
    expect(transit).toBeChecked();
    await user.click(within(mode).getByRole('radio', { name: labels.car.mode }));

    const route = screen.getByRole('button', {
      name: labels.car.rowLabel
        .replace('{{name}}', destination.label[locale])
        .replace('{{minutes}}', '8')
        .replace('{{distance}}', locale === 'ro' ? '3,5 km' : '3.5 km'),
    });
    await user.click(route);
    expect(route).toHaveAttribute('aria-pressed', 'true');
    const map = await screen.findByRole('region', { name: labels.car.mapLabel });
    expect(
      within(map).getByRole('img', { name: `accessibility-car-${destination.id}` }),
    ).toBeVisible();
    expect(
      within(map).queryByRole('img', { name: /accessibility-(walk|ride)-/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(labels.car.source)).toBeVisible();
    expect(screen.queryByText(labels.routesTitle)).not.toBeInTheDocument();

    await user.click(transit);
    expect(screen.getByText(labels.routesTitle)).toBeVisible();
  });

  it.each([
    {
      locale: 'ro',
      copy,
      tram: { label: 'Tramvaiul 9', text: /^cu tramvaiul(, din stația \S.*)?$/ },
      metro: { label: 'Metroul M2', text: (stop: string) => `cu metroul, din stația ${stop}` },
      word: /\blinia\b/i,
    },
    {
      locale: 'en',
      copy: en.report.chapters.accessibility,
      tram: { label: 'Tram 9', text: /^by tram(, from \S.* stop)?$/ },
      metro: { label: 'Metro M2', text: (stop: string) => `by metro, from ${stop} stop` },
      word: /\bline\b/i,
    },
  ] as const)(
    'names the vehicle next to each line badge, never the bare word “line”, in $locale',
    async ({ locale, copy: labels, tram, metro, word }) => {
      const report = readyReport();
      const section = report.result.sections.accessibility;
      const first = section?.destinations[0];
      if (!section || !first?.route) throw new Error('The fixture has no transit destination');
      // Reports store the metro as GTFS `subway`; the site must still say „metroul”.
      section.destinations[0] = { ...first, route: { ...first.route, ref: 'M2', mode: 'subway' } };
      if (section.status !== 'scored') throw new Error('The fixture has no scored transit');
      const stopIndex = section.stops.findIndex((stop) => stop.name !== null);
      const stop = section.stops[stopIndex];
      if (!stop?.name) throw new Error('The fixture has no named stop');
      section.stops[stopIndex] = { ...stop, routes: [...stop.routes, 'M2'] };
      const { container } = await renderWithProviders(
        <AccessibilityChapter report={report} onOpenChapter={vi.fn()} />,
        { locale },
      );

      const station = await screen.findByRole('button', {
        name: locale === 'ro' ? /^Gara Timișoara Nord, 39/ : /^Timișoara North Station, 39/,
      });
      // The row button names itself, so the line must be part of its accessible name.
      expect(station).toHaveAccessibleName(new RegExp(`, ${tram.label}$`));
      expect(within(station).getByRole('img', { name: tram.label })).toHaveTextContent('9');
      expect(within(station).getByText(tram.text)).toBeVisible();

      const metroRow = screen.getByRole('button', {
        name: new RegExp(`^${first.label[locale]}, `),
      });
      expect(metroRow).toHaveAccessibleName(new RegExp(`, ${metro.label}$`));
      expect(within(metroRow).getByRole('img', { name: metro.label })).toHaveTextContent('M2');
      expect(within(metroRow).getByText(metro.text(stop.name))).toBeVisible();

      expect(screen.getByText(labels.routesNote)).toBeVisible();
      expect(container.textContent).not.toMatch(word);
    },
  );

  it('explains when an older report has no driving data', async () => {
    const { user } = await renderWithProviders(
      <AccessibilityChapter report={readyReport()} onOpenChapter={vi.fn()} />,
    );
    await user.click(await screen.findByRole('radio', { name: copy.car.mode }));
    expect(screen.getByText(copy.car.unavailable)).toBeVisible();
    expect(screen.getByText(scoreEyebrow)).toBeVisible();
  });

  it.each([
    { locale: 'ro', copy, name: 'Gară de test', distance: '3,5 km' },
    {
      locale: 'en',
      copy: en.report.chapters.accessibility,
      name: 'Test station',
      distance: '3.5 km',
    },
  ] as const)(
    'shows the road map without a transit route or score in $locale',
    async ({ locale, copy: labels, name, distance }) => {
      const destination = readyReport().result.sections.accessibility?.destinations[0];
      if (!destination) throw new Error('The fixture has no destination');
      const report = readyReport({
        ...FREIDORF_REPORT_RESULT,
        accessibility: {
          status: 'car_only',
          destinations: [
            {
              ...destination,
              id: 'test-station',
              label: { ro: 'Gară de test', en: 'Test station' },
              car_route: { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' },
              minutes: null,
              route: null,
              path: [],
            },
          ],
        },
      });
      delete report.result.categories.accessibility;
      const { user } = await renderWithProviders(
        <AccessibilityChapter report={report} onOpenChapter={vi.fn()} />,
        { locale },
      );
      expect(await screen.findByRole('heading', { name: labels.headlineNoData })).toBeVisible();
      const map = await screen.findByRole('region', { name: labels.car.mapLabel });
      const line = within(map).getByRole('img', { name: 'accessibility-car-test-station' });
      const departure = screen.getByText(
        labels.car.departureAddress.replace('{{address}}', report.address_text),
      );
      expect(departure).toBeVisible();
      expect(map).not.toContainElement(departure);
      expect(line).toBeVisible();
      expect(map).not.toHaveTextContent(/\S/);
      await user.click(
        screen.getByRole('button', {
          name: labels.car.rowLabel
            .replace('{{name}}', name)
            .replace('{{minutes}}', '8')
            .replace('{{distance}}', distance),
        }),
      );
      expect(departure).toBeVisible();
      expect(line).toBeVisible();
      expect(map).not.toHaveTextContent(/\S/);
      expect(screen.queryByText(labels.routesTitle)).not.toBeInTheDocument();
      expect(screen.queryByText(labels.badge)).not.toBeInTheDocument();
      expect(screen.queryByRole('radio', { name: labels.transitMode })).not.toBeInTheDocument();
    },
  );

  it.each([
    { quality: 'gtfs', date: 'not-a-date', displayedDate: null },
    { quality: 'gtfs', date: '2026-02-30', displayedDate: null },
    { quality: 'gtfs', date: '2026-11-03', displayedDate: '3 nov. 2026' },
    { quality: 'osm_only', date: '2026-11-03', displayedDate: null },
  ])(
    'cites only the timetable used ($quality, $date)',
    async ({ quality, date, displayedDate }) => {
      const accessibility = FREIDORF_REPORT_RESULT.accessibility;
      if (!accessibility || typeof accessibility !== 'object') {
        throw new Error('The Freidorf fixture has no accessibility section');
      }
      const report = readyReport({
        ...FREIDORF_REPORT_RESULT,
        accessibility: { ...accessibility, data_quality: quality, reference_date: date },
        snapshot: { period: '2026-11-01', source_dates: { gtfs: '2026-11-25', osm: '2026-11-01' } },
      });
      await renderWithProviders(
        <>
          <AccessibilityChapter report={report} onOpenChapter={vi.fn()} />
          <ClosingMethod report={report} />
        </>,
      );

      const closingSource = ro.report.chapters.closing.method.sources.gtfs;
      const isGtfsSource = (text: string) => text.includes(`${copy.sources.gtfs} ·`);
      expect(screen.getByText(scoreEyebrow)).toBeInTheDocument();
      expect(
        screen.getByText((text) => text.includes(`${copy.sources.osm} ·`)),
      ).toBeInTheDocument();
      expect(screen.queryByText(/25 nov\.? 2026/)).not.toBeInTheDocument();
      if (displayedDate) {
        expect(
          screen.getByText(copy.sourceTimetable.replace('{{date}}', displayedDate)),
        ).toBeVisible();
        expect(
          screen.getByText((text) => text.includes(`${copy.sources.gtfs} · ${displayedDate}`)),
        ).toBeInTheDocument();
        expect(screen.getByText(closingSource)).toBeVisible();
        expect(screen.getByText(displayedDate.replace('.', ''))).toBeVisible();
      } else {
        expect(
          screen.getByText(quality === 'osm_only' ? copy.sourceOsm : copy.sourceTimetableUndated),
        ).toBeVisible();
        expect(screen.queryByText(isGtfsSource)).not.toBeInTheDocument();
        expect(screen.queryByText(closingSource)).not.toBeInTheDocument();
      }
    },
  );

  it('shows the road card and leaves Accessibility out of the summary when the zone is car only', async () => {
    const destination = readyReport().result.sections.accessibility?.destinations[0];
    if (!destination) throw new Error('The fixture has no destination');
    const report = readyReport({
      ...FREIDORF_REPORT_RESULT,
      accessibility: {
        schema_version: 1,
        status: 'car_only',
        destinations: [
          {
            ...destination,
            car_route: { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' },
            minutes: null,
            route: null,
            path: [],
          },
        ],
      },
      categories: {
        ...(FREIDORF_REPORT_RESULT.categories as Record<string, unknown>),
        accessibility: { score: null, city_avg: null, percentile: null, histogram: [], weight: 0 },
      },
    });
    expect(report.result.sections.accessibility?.status).toBe('car_only');

    await renderWithProviders(<AccessibilityChapter report={report} onOpenChapter={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: copy.headlineNoData })).toBeVisible();
    expect(screen.getByRole('region', { name: copy.car.mapLabel })).toBeVisible();

    const scored = scoredCategories(report.result).map((category) => category.key);
    expect(scored).toContain('safety');
    expect(scored).not.toContain('accessibility');
  });
});
