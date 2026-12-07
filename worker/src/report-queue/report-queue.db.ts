import { randomUUID } from 'node:crypto';

import type { Sql, SqlQueries } from '../db/sql.ts';
import { WorkerError } from '../lib/errors.ts';
import { isMissingReportClaimFunction } from '../report/report-errors.ts';

export const REPORT_QUEUE_CHANNEL = 'online_report_queued';

export type ReportClaim = { reportId: string; claimId: string | null };

export async function claimNextReport(sql: Sql): Promise<ReportClaim | null> {
  const claimId = randomUUID();
  try {
    const [row] = await sql<{ id: string | null }[]>`
      select private.claim_next_online_report(${claimId}) as id
    `;
    return row?.id ? { reportId: row.id, claimId } : null;
  } catch (error) {
    if (!isMissingReportClaimFunction(error)) throw error;
    const [row] = await sql<
      { id: string | null }[]
    >`select private.claim_next_online_report() as id`;
    return row?.id ? { reportId: row.id, claimId: null } : null;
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
