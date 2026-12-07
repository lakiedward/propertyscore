import { buildReportRow, FREIDORF_REPORT_RESULT } from '@/test/factories/smart-check-report';
import { parseReportResult } from './report.utils';
import type { ReadyReport } from './report.types';
import {
  declaredFloor,
  hasDeclaredDetails,
  reportBuilding,
  viewingQuestions,
} from './viewing.utils';

function readyReport(
  overrides: Parameters<typeof buildReportRow>[0] = {},
  result: Record<string, unknown> = FREIDORF_REPORT_RESULT,
): ReadyReport {
  const parsed = parseReportResult(result);
  if (!parsed) throw new Error('Fixture result does not parse');
  return { ...buildReportRow(overrides), status: 'ready', result: parsed };
}

function withSections(sections: Record<string, unknown>) {
  return { ...FREIDORF_REPORT_RESULT, ...sections };
}

describe('viewing.utils', () => {
  describe('viewingQuestions', () => {
    it('lists the report questions first, then the seismic ones, each once', () => {
      const report = readyReport(
        {},
        withSections({
          questions: { codes: ['bedroom_facade_side', 'seismic_risk_class'] },
          seismic: Object.assign({}, FREIDORF_REPORT_RESULT.seismic, {
            question_codes: ['consolidation_and_expertise', 'seismic_risk_class'],
          }),
        }),
      );

      expect(viewingQuestions(report)).toEqual([
        { code: 'bedroom_facade_side', topic: 'noise' },
        { code: 'seismic_risk_class', topic: 'seismic' },
        { code: 'consolidation_and_expertise', topic: 'seismic' },
      ]);
    });

    it('leaves out codes it has no text for', () => {
      const report = readyReport(
        {},
        withSections({ questions: { codes: ['future_question', 'construction_year'] } }),
      );

      expect(viewingQuestions(report).map(({ code }) => code)).toEqual([
        'construction_year',
        'consolidation_and_expertise',
      ]);
    });

    it('reads old reports without question codes', () => {
      const seismic = Object.fromEntries(
        Object.entries(Object.assign({}, FREIDORF_REPORT_RESULT.seismic)).filter(
          ([key]) => key !== 'question_codes',
        ),
      );
      const report = readyReport({}, withSections({ questions: null, seismic }));

      expect(viewingQuestions(report)).toEqual([]);
    });
  });

  describe('reportBuilding', () => {
    it('takes the year and period from the seismic section', () => {
      expect(reportBuilding(readyReport())).toEqual({ year: 1978, period: 'p100_1978' });
    });

    it('falls back to the declared year without a period', () => {
      const report = readyReport(
        { declared_construction_year: 1965 },
        withSections({ seismic: null }),
      );

      expect(reportBuilding(report)).toEqual({ year: 1965, period: null });
    });

    it('drops a period it does not know', () => {
      const report = readyReport(
        {},
        withSections({
          seismic: Object.assign({}, FREIDORF_REPORT_RESULT.seismic, {
            building: { construction_year: 2030, period: 'p200', codes: [] },
          }),
        }),
      );

      expect(reportBuilding(report)?.period).toBeNull();
    });

    it('is unknown without a year', () => {
      expect(reportBuilding(readyReport({}, withSections({ seismic: null })))).toBeNull();
    });
  });

  describe('declaredFloor', () => {
    it.each([
      [null, null],
      [0, { kind: 'ground' }],
      [-1, { kind: 'basement' }],
      [-2, { kind: 'basement' }],
      [4, { kind: 'floor', floor: 4 }],
    ])('reads %s', (floor, expected) => {
      expect(declaredFloor(floor)).toEqual(expected);
    });
  });

  describe('hasDeclaredDetails', () => {
    it('is false when nothing is declared', () => {
      expect(hasDeclaredDetails(readyReport())).toBe(false);
    });

    it('counts a declared "no" for the lift', () => {
      expect(hasDeclaredDetails(readyReport({ declared_has_elevator: false }))).toBe(true);
    });
  });
});
