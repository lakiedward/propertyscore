import { z } from 'zod';
import { AppError, type AppErrorReason } from '@/lib/errors';
import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import {
  adminReportCountsSchema,
  adminReportSchema,
  unlimitedAccountSchema,
  type AdminReportFilters,
} from '../smart-check-admin.types';

const REPORTS_PAGE_SIZE = 50;

const RETRY_REASONS = new Map<string, AppErrorReason>([
  ['report_not_retryable', 'report_not_retryable'],
]);

const ACCESS_REASONS = new Map<string, AppErrorReason>([
  ['account_not_found', 'account_not_found'],
]);

export type AdminReportsCursor = { createdAt: string; id: string };

function parseRows<Schema extends z.ZodType>(schema: Schema, data: unknown, label: string) {
  const parsed = z.array(schema).safeParse(data);
  if (!parsed.success) {
    throw new AppError('unknown', `${label} does not match its schema`);
  }
  return parsed.data;
}

export async function listAdminReports(
  { status, search }: AdminReportFilters,
  cursor: AdminReportsCursor | null,
) {
  const term = search.trim();
  const { data, error } = await supabase.rpc('admin_list_online_reports', {
    p_status: status,
    ...(term ? { p_search: term } : {}),
    ...(cursor ? { p_before: cursor.createdAt, p_before_id: cursor.id } : {}),
    p_limit: REPORTS_PAGE_SIZE,
  });
  if (error) throw toAppError(error);
  const items = parseRows(adminReportSchema, data, 'Admin report list');
  const last = items.at(-1);
  const nextCursor: AdminReportsCursor | null =
    last && items.length === REPORTS_PAGE_SIZE ? { createdAt: last.created_at, id: last.id } : null;
  return { items, nextCursor };
}

export async function getAdminReportCounts() {
  const { data, error } = await supabase.rpc('admin_online_report_counts');
  if (error) throw toAppError(error);
  const [counts] = parseRows(adminReportCountsSchema, data, 'Admin report counts');
  return counts ?? { attention: 0, queued: 0, generating: 0, failed: 0, ready: 0 };
}

export async function retryAdminReport(reportId: string) {
  const { error } = await supabase.rpc('admin_retry_online_report', { p_report_id: reportId });
  if (error) throw toAppError(error, RETRY_REASONS);
}

export async function listUnlimitedAccounts() {
  const { data, error } = await supabase.rpc('list_smartcheck_unlimited_accounts');
  if (error) throw toAppError(error);
  return parseRows(unlimitedAccountSchema, data, 'Unlimited account list');
}

export async function setUnlimitedAccess({
  email,
  isUnlimited,
}: {
  email: string;
  isUnlimited: boolean;
}) {
  const { error } = await supabase.rpc('set_smartcheck_unlimited', {
    p_email: email,
    p_is_unlimited: isUnlimited,
  });
  if (error) throw toAppError(error, ACCESS_REASONS);
}
