import { screen } from '@testing-library/react';
import { FREIDORF_REPORT_RESULT, buildReportRow } from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import type { ReadyReport } from '../../report.types';
import { parseReportResult } from '../../report.utils';
import { ReportHero } from './report-hero';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

type Zone = Record<string, unknown>;

function readyReport(zone: Zone = {}): ReadyReport {
  const raw = FREIDORF_REPORT_RESULT as { zone: Zone };
  const result = parseReportResult({ ...raw, zone: { ...raw.zone, ...zone } });
  if (!result) throw new Error('The Freidorf fixture no longer parses');
  return { ...buildReportRow(), status: 'ready', result };
}

describe('ReportHero city position', () => {
  const iasi = { histogram_unit: 'built_area_pct', percentile: 54.2, score: 40, city_avg: 43 };

  it.each([
    {
      locale: 'ro',
      zone: iasi,
      line: 'Mai bine decât 54% din Timișoara',
      note: /^Media orașului 43\. Cel mai bun scor 80\.$/,
    },
    {
      locale: 'en',
      zone: iasi,
      line: 'Better than 54% of Timișoara',
      note: /^City average 43\. Best score 80\.$/,
    },
    {
      locale: 'ro',
      zone: { ...iasi, histogram_unit: undefined },
      line: 'Mai bine decât 54% din zonele din Timișoara',
      note: /^Media orașului 43\./,
    },
    {
      locale: 'en',
      zone: { ...iasi, histogram_unit: undefined },
      line: 'Better than 54% of the areas in Timișoara',
      note: /^City average 43\./,
    },
    {
      locale: 'ro',
      zone: { percentile: 99.5 },
      line: 'Printre cele mai bune zone din Timișoara',
      note: /^Media orașului 47\./,
    },
    {
      locale: 'en',
      zone: { percentile: 0.5 },
      line: 'Among the weakest areas in Timișoara',
      note: /^City average 47\./,
    },
  ] as const)('says „$line” under the score in $locale', async ({ locale, zone, line, note }) => {
    await renderWithProviders(<ReportHero report={readyReport(zone)} />, { locale });

    expect(await screen.findByText(line)).toBeVisible();
    expect(screen.getByText(note)).toBeVisible();
    expect(
      screen.queryByText(/(Peste|Sub|La) media din|(Above|Below|At) the .* average/),
    ).toBeNull();
  });

  it('has no position line without a percentile or in a flat city', async () => {
    const { unmount } = await renderWithProviders(
      <ReportHero report={readyReport({ percentile: null })} />,
    );
    expect(await screen.findByText(/^Media orașului 47\./)).toBeVisible();
    expect(screen.queryByText(/Mai bine decât|Printre cele/)).not.toBeInTheDocument();
    unmount();

    await renderWithProviders(
      <ReportHero report={readyReport({ city_min: 47, city_max: 47, score: 47 })} />,
    );
    expect(await screen.findByText(/^Media orașului 47\./)).toBeVisible();
    expect(screen.queryByText(/Mai bine decât|Printre cele/)).not.toBeInTheDocument();
  });
});
