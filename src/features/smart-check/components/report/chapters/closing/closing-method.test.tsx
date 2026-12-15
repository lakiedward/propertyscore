import { screen } from '@testing-library/react';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { FREIDORF_REPORT_RESULT, buildReportRow } from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import type { ReadyReport } from '../../../../report.types';
import { parseReportResult } from '../../../../report.utils';
import { ClosingMethod } from './closing-method';

const FORMULA = FREIDORF_REPORT_RESULT.formula as { label: string; weights: object };

function readyReport(label: string): ReadyReport {
  const result = parseReportResult({ ...FREIDORF_REPORT_RESULT, formula: { ...FORMULA, label } });
  if (!result) throw new Error('The Freidorf fixture does not parse');
  return { ...buildReportRow(), status: 'ready', result };
}

describe('ClosingMethod', () => {
  it.each([
    ['ro', ro],
    ['en', en],
  ] as const)('notes the recalibrated scale for a v5 report in %s', async (locale, strings) => {
    await renderWithProviders(<ClosingMethod report={readyReport('v5')} />, { locale });
    const method = strings.report.chapters.closing.method;
    expect(screen.getByText(method.title)).toBeVisible();
    expect(screen.getByText((text) => text.includes(method.recalibrated))).toBeVisible();
  });

  it.each(['v3', 'v4'])('keeps the %s report without the recalibration note', async (label) => {
    await renderWithProviders(<ClosingMethod report={readyReport(label)} />);
    expect(
      screen.queryByText((text) => text.includes(ro.report.chapters.closing.method.recalibrated)),
    ).not.toBeInTheDocument();
  });
});
