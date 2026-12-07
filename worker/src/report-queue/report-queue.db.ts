import { randomUUID } from 'node:crypto';

import type { Sql, SqlQueries } from '../db/sql.ts';
import { WorkerError } from '../lib/errors.ts';
import { isMissingReportClaimFunction } from '../report/report-errors.ts';
import { failReport } from '../report/report.db.ts';

export const REPORT_QUEUE_CHANNEL = 'online_report_queued';

export type ReportClaim = { reportId: string; claimId: string | null; attempt: number };
export type ReportFailureOutcome = 'requeued' | 'failed' | 'unchanged';

async function readClaim(
  sql: Sql,
  reportId: string | null | undefined,
  claimId: string | null,
): Promise<ReportClaim | null> {
  if (!reportId) return null;
  const [row] = await sql<{ attempt: number }[]>`
    select generation_attempts as attempt from public.online_reports where id = ${reportId}
      ${claimId === null ? sql`` : sql`and generation_claim_id = ${claimId}`}
  `;
  return row ? { reportId, claimId, attempt: row.attempt } : null;
}

export async function claimNextReport(sql: Sql): Promise<ReportClaim | null> {
  const claimId = randomUUID();
  try {
    const [row] = await sql<{ id: string | null }[]>`
      select private.claim_next_online_report(${claimId}) as id
    `;
    return await readClaim(sql, row?.id, claimId);
  } catch (error) {
    if (!isMissingReportClaimFunction(error)) throw error;
    const [row] = await sql<
      { id: string | null }[]
    >`select private.claim_next_online_report() as id`;
    return readClaim(sql, row?.id, null);
  }
}

export async function retryOrFailReport(
  sql: Sql,
  claim: ReportClaim,
  code: string,
): Promise<ReportFailureOutcome> {
  try {
    const [row] = await sql<{ outcome: ReportFailureOutcome }[]>`
      select private.retry_or_fail_online_report(
        ${claim.reportId}, ${code}, ${claim.attempt}::smallint, ${claim.claimId}::uuid
      ) as outcome
    `;
    if (!row) throw new WorkerError('report_database_failed', 'Report failure was not recorded');
    return row.outcome;
  } catch (error) {
    if (!isMissingReportClaimFunction(error)) throw error;
    await failReport(sql, claim.reportId, code, claim.claimId);
    return 'failed';
  }
}

export async function reportPdfPath(sql: SqlQueries, reportId: string): Promise<string> {
  const [row] = await sql<{ path: string | null }[]>`
    select private.online_report_pdf_path(${reportId}) as path
  `;
  if (!row?.path) throw new WorkerError('report_not_found', 'No report with this id');
  return row.path;
}

export async function attachReportPdf(
  sql: SqlQueries,
  reportId: string,
  path: string,
): Promise<void> {
  await sql`select private.attach_online_report_pdf(${reportId}, ${path})`;
}
