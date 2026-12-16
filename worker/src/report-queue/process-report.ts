import type { Sql } from '../db/sql.ts';
import { errorCode, WorkerError } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';
import { generateReport } from '../report/generate-report.ts';
import { reportStageError } from '../report/report-errors.ts';
import type { ReportSection } from '../report/report-section.ts';
import { readReadyReport } from '../report-pdf/report-pdf.db.ts';
import type { ValhallaClient } from '../routing/valhalla.ts';
import type { EarthquakeCatalog } from '../scoring/seismic/earthquake-catalog.ts';
import type { ReportPdfStorage } from './report-pdf-storage.ts';
import { registerNewReportPdf, type RenderReport } from './report-pdf-variants.ts';
import {
  attachReportPdf,
  reportPdfPath,
  retryOrFailReport,
  type ReportClaim,
  type ReportFailureOutcome,
} from './report-queue.db.ts';

const PDF_ATTEMPTS = 2;

export type ProcessReportOptions = ReportClaim & {
  sql: Sql;
  sections: readonly ReportSection[];
  renderReport: RenderReport;
  storage: ReportPdfStorage;
  logger: Logger;
  router?: ValhallaClient | null;
  earthquakes?: EarthquakeCatalog | null;
  leaseRenewalMs?: number;
};

type ReportQueueOptions = Omit<ProcessReportOptions, keyof ReportClaim>;

export function reportQueueProcess(
  options: ReportQueueOptions,
  run: (options: ProcessReportOptions) => Promise<void> = processReport,
): (claim: ReportClaim) => Promise<void> {
  return (claim) => run({ ...options, ...claim });
}

export class ReportAttemptError extends WorkerError {
  readonly outcome: ReportFailureOutcome;

  constructor(outcome: ReportFailureOutcome, cause: unknown) {
    super(errorCode(cause), cause instanceof Error ? cause.message : 'Report attempt failed', {
      cause,
    });
    this.outcome = outcome;
  }
}

async function withAttempts<T>(
  attempts: number,
  logger: Logger,
  reportId: string,
  run: () => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const failure = reportStageError(error, 'report_pdf_failed');
      if (attempt >= attempts) throw failure;
      logger.warn('report pdf attempt failed', {
        report_id: reportId,
        attempt,
        code: errorCode(failure),
      });
    }
  }
}

export async function processReport(options: ProcessReportOptions): Promise<void> {
  const { sql, reportId, claimId, logger } = options;
  let outcome: ReportFailureOutcome | undefined;
  try {
    await generateReport({
      sql,
      reportId,
      claimId,
      leaseRenewalMs: options.leaseRenewalMs,
      sections: options.sections,
      router: options.router ?? null,
      earthquakes: options.earthquakes ?? null,
      logger,
      handleFailure: async (code) => {
        outcome = await retryOrFailReport(sql, options, code);
      },
      deliver: async (transaction) => {
        const raw = await readReadyReport(transaction, reportId);
        const path = await reportPdfPath(transaction, reportId);
        const bytes = await withAttempts(PDF_ATTEMPTS, logger, reportId, async () => {
          const pdf = await options.renderReport(raw);
          await options.storage.upload(path, pdf);
          return pdf.length;
        });
        await attachReportPdf(transaction, reportId, path);
        await registerNewReportPdf(transaction, reportId, path);
        logger.info('report pdf stored', { report_id: reportId, bytes });
      },
    });
  } catch (error) {
    if (outcome !== undefined) throw new ReportAttemptError(outcome, error);
    throw error;
  }
}
