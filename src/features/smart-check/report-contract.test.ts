import workerExampleReport from '../../../worker/src/report-pdf/fixtures/example-report.json';
import { scoredCategories } from './report-summary.utils';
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

  it('retains the weights of the zone and each category even when small bins round to zero', () => {
    const base = workerExampleReport.result;
    const distribution = {
      histogram_unit: 'built_area_pct',
      histogram: Array.from({ length: 20 }, (_, i) => (i === 0 ? 100 : 0)),
      histogram_weights: Array.from({ length: 20 }, (_, i) =>
        i === 0 ? '120000012345678901' : i === 1 ? '1' : '0',
      ),
    };
    const result = parseReportResult({
      ...base,
      zone: { ...base.zone, ...distribution },
      categories: {
        ...base.categories,
        accessibility: { ...base.categories.accessibility, ...distribution },
      },
    });
    if (!result) throw new Error('Invalid weighted report');
    expect(result.zone.histogram_weights).toEqual(distribution.histogram_weights);
    expect(result.categories.accessibility?.histogram_weights).toEqual(
      distribution.histogram_weights,
    );
    expect(scoredCategories(result).find((item) => item.key === 'accessibility')?.isFlat).toBe(
      false,
    );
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
