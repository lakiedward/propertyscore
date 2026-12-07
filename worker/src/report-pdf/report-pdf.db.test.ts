import { describe, expect, it, vi } from 'vitest';

import type { SqlQueries } from '../db/sql.ts';
import { readReadyReport, readStoredReportPdf } from './report-pdf.db.ts';

const REPORT_ID = 'd1000000-0000-4000-8000-000000000001';

describe('report PDF input', () => {
  it.each(['ro', 'en'] as const)(
    'keeps the saved %s locale for generation and refresh',
    async (locale) => {
      const query = vi.fn().mockResolvedValue([
        {
          number: '17',
          address_text: 'Example address',
          latitude: 45,
          longitude: 21,
          status: 'ready',
          generated_at: new Date('2026-11-04T09:00:00Z'),
          locale,
          result: {},
          pdf_path: 'reports/example.pdf',
        },
      ]);
      const sql = query as unknown as SqlQueries;

      await expect(readReadyReport(sql, REPORT_ID)).resolves.toMatchObject({
        id: REPORT_ID,
        locale,
      });
      await expect(readStoredReportPdf(sql, REPORT_ID)).resolves.toMatchObject({
        path: 'reports/example.pdf',
        input: { id: REPORT_ID, locale },
      });
      expect(query).toHaveBeenCalledTimes(2);
      expect(query).toHaveBeenCalledWith(
        [expect.stringMatching(/\blocale\b/), expect.any(String)],
        REPORT_ID,
      );
    },
  );
});
