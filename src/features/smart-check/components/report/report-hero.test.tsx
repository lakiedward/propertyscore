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
  it.each([
    {
      locale: 'ro',
      zone: { histogram_unit: 'built_area_pct', percentile: 72.4, score: 61, city_avg: 54.2 },
      line: 'Mai bine decât 72% din Timișoara',
      note: /^Peste media din Timișoara \(54\)\. Cel mai bun scor 80\.$/,
    },
    {
      locale: 'en',
      zone: { histogram_unit: 'built_area_pct', percentile: 72.4, score: 61, city_avg: 54.2 },
      line: 'Better than 72% of Timișoara',
      note: /^Above the Timișoara average \(54\)\. Best score 80\.$/,
    },
    {
      locale: 'ro',
      zone: { score: 47.4 },
      line: 'Mai bine decât 52% din zonele din Timișoara',
      note: /^La media din Timișoara \(47\)\./,
    },
    {
      locale: 'en',
      zone: { score: 40 },
      line: 'Better than 52% of the areas in Timișoara',
      note: /^Below the Timișoara average \(47\)\./,
    },
    {
      locale: 'ro',
      zone: { percentile: 99.5, score: 47 },
      line: 'Printre cele mai bune zone din Timișoara',
      note: /^La media din Timișoara/,
    },
    {
      locale: 'en',
      zone: { percentile: 0.5, score: 21 },
      line: 'Among the weakest areas in Timișoara',
      note: /^Below the Timișoara average \(47\)\./,
    },
  ] as const)('says „$line” under the score in $locale', async ({ locale, zone, line, note }) => {
    await renderWithProviders(<ReportHero report={readyReport(zone)} />, { locale });

    expect(await screen.findByText(line)).toBeVisible();
    expect(screen.getByText(note)).toBeVisible();
  });

  it('has no position line without a percentile and keeps the plain average in a flat city', async () => {
    const { unmount } = await renderWithProviders(
      <ReportHero report={readyReport({ percentile: null, score: 47 })} />,
    );
    expect(await screen.findByText(/^La media din Timișoara \(47\)\./)).toBeVisible();
    expect(screen.queryByText(/Mai bine decât|Printre cele/)).not.toBeInTheDocument();
    unmount();

    await renderWithProviders(
      <ReportHero report={readyReport({ city_min: 47, city_max: 47, score: 47 })} />,
    );
    expect(await screen.findByText(/^Media orașului 47\./)).toBeVisible();
    expect(screen.queryByText(/Mai bine decât|Printre cele|media din/)).not.toBeInTheDocument();
  });
});
