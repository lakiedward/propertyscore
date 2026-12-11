import { screen } from '@testing-library/react';
import {
  buildReportRow,
  buildZoneHistogramResult,
  FREIDORF_REPORT_RESULT,
} from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import type { ReadyReport } from '../../report.types';
import { scoredCategories } from '../../report-summary.utils';
import { parseReportResult } from '../../report.utils';
import { AccessibilityChapter } from './chapters/accessibility-chapter';
import { ChapterScoreBlock } from './chapters/shared/chapter-score-block';
import { SummaryHighlights } from './summary/summary-highlights';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

function readyReport(raw: Record<string, unknown>): ReadyReport {
  const result = parseReportResult(raw);
  if (!result) throw new Error('The Freidorf fixture no longer parses');
  return { ...buildReportRow(), status: 'ready', result };
}

const UNITS = [
  {
    scenario: 'built-up area',
    raw: buildZoneHistogramResult(),
    noise: 'Mai liniștit decât 33% din Timișoara',
    headline: 'Mai bine decât 63% din oraș',
    lead: 'De aici ajungi cu transportul public mai ușor decât din 63% din oraș.',
    standing: /^Mai bine decât \d+% din Timișoara\. Media/u,
  },
  {
    scenario: 'area counts',
    raw: FREIDORF_REPORT_RESULT,
    noise: 'Mai liniștit decât 33% din zonele din Timișoara',
    headline: 'Mai bine decât 63% din zonele orașului',
    lead: 'De aici ajungi cu transportul public mai ușor decât din 63% din zonele orașului.',
    standing: /^Mai bine decât \d+% din zonele din Timișoara\. Media/u,
  },
] as const;

describe('percentile wording', () => {
  it.each(UNITS)('matches the noise headline to $scenario', async ({ raw, noise }) => {
    await renderWithProviders(
      <ChapterScoreBlock report={readyReport(raw)} chapter="noise" hue="noise" sourceLabels={{}} />,
    );

    expect(await screen.findByText(/Mai liniștit decât/u)).toHaveTextContent(noise);
  });

  it.each(UNITS)(
    'matches the accessibility lead and headline to $scenario',
    async ({ raw, headline, lead }) => {
      await renderWithProviders(
        <AccessibilityChapter report={readyReport(raw)} onOpenChapter={vi.fn()} />,
      );

      expect(await screen.findByText(new RegExp(`${lead}$`, 'u'))).toBeInTheDocument();
      expect(screen.getByText(/^Mai bine decât/u)).toHaveTextContent(headline);
    },
  );

  it.each(UNITS)('matches the summary standing to $scenario', async ({ raw, standing }) => {
    const result = readyReport(raw).result;
    await renderWithProviders(
      <SummaryHighlights
        scored={scoredCategories(result)}
        cityName={result.city.name}
        onOpenChapter={vi.fn()}
      />,
    );

    expect(await screen.findAllByText(standing)).not.toHaveLength(0);
  });
});
