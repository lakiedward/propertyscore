import workerExampleReport from '../../../worker/src/report-pdf/fixtures/example-report.json';
import { REPORT_SECTION_SCHEMAS } from './report.schemas';
import { parseReportResult } from './report.utils';

describe('report contract with the worker', () => {
  it('reads every section of the report the worker renders as a PDF', () => {
    const result = parseReportResult(workerExampleReport.result);

    expect(result).not.toBeNull();
    expect(result?.unreadableSections).toEqual([]);
    for (const key of Object.keys(REPORT_SECTION_SCHEMAS)) {
      if (key in workerExampleReport.result) {
        expect(result?.sections[key as keyof typeof REPORT_SECTION_SCHEMAS]).not.toBeNull();
      }
    }
  });

  it.each([33, 0.23])('reads a reach share of %s percent', (sharePct) => {
    const accessibility = workerExampleReport.result.accessibility;
    const result = parseReportResult({
      ...workerExampleReport.result,
      accessibility: {
        ...accessibility,
        reach: {
          ...accessibility.reach,
          share_pct: sharePct,
          shares: accessibility.reach.shares.map((share) => ({ ...share, share_pct: sharePct })),
        },
      },
    });

    expect(result?.unreadableSections).toEqual([]);
    expect(result?.sections.accessibility).toMatchObject({
      reach: { share_pct: sharePct, shares: [{ share_pct: sharePct }, {}, {}] },
    });
  });
});
