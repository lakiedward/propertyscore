import type {
  ReportPdfRequest,
  ReportPdfResponse,
} from '../../../../supabase/functions/_shared/types';
import { z } from 'zod';
import { env } from '@/config/env';
import { AppError, type AppErrorReason } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { supabase } from '@/lib/supabase/client';
import type { LngLat } from '@/lib/geocoding/lng-lat';
import type { Tables } from '@/lib/supabase/database.types';
import { toAppError } from '@/lib/supabase/errors';
import { shareTokenSchema } from '../report.schemas';
import type { CheckOrder } from '../smart-check.schemas';
import { parseReportResult } from '../report.utils';

export const MY_REPORTS_PAGE_SIZE = 24;

const REPORT_COLUMNS =
  'id, owner_id, number, status, address_text, latitude, longitude, declared_rooms, declared_area_m2, declared_floor, declared_building_floors, declared_construction_year, overall_score, result, pdf_path, created_at, generated_at, last_error_code' as const;

const MY_REPORT_COLUMNS =
  'id, number, status, address_text, overall_score, pdf_path, created_at, generated_at, last_error_code' as const;

const reportIdSchema = z.uuid();

const CREATE_REPORT_REASONS = new Map<string, AppErrorReason>([
  ['address_invalid', 'address_invalid'],
  ['location_invalid', 'location_invalid'],
  ['outside_coverage', 'smartCheckOutsideCoverage'],
  ['no_ready_snapshot', 'no_ready_snapshot'],
  ['payment_required', 'payment_required'],
]);

type ReportRow = Pick<
  Tables<'online_reports'>,
  | 'id'
  | 'number'
  | 'status'
  | 'address_text'
  | 'latitude'
  | 'longitude'
  | 'declared_rooms'
  | 'declared_area_m2'
  | 'declared_floor'
  | 'declared_building_floors'
  | 'declared_construction_year'
  | 'overall_score'
  | 'pdf_path'
  | 'created_at'
  | 'generated_at'
  | 'last_error_code'
> & { result: unknown; owner_id: string | null };

function withRetrying<Row extends Pick<Tables<'online_reports'>, 'status' | 'last_error_code'>>({
  last_error_code,
  ...row
}: Row) {
  return { ...row, is_retrying: row.status === 'queued' && last_error_code !== null };
}

function toReport({ result, ...row }: ReportRow) {
  const report = withRetrying(row);
  if (report.status !== 'ready') return { ...report, result: null };
  const parsed = parseReportResult(result);
  if (!parsed) {
    throw new AppError('unknown', 'Online report result does not match its schema');
  }
  return { ...report, result: parsed };
}

export async function getReport(id: string) {
  if (!reportIdSchema.safeParse(id).success) {
    throw new AppError('not_found', 'Online report id is not a uuid');
  }
  const { data, error } = await supabase
    .from('online_reports')
    .select(REPORT_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw toAppError(error);
  if (!data) throw new AppError('not_found', 'Online report not found');
  return toReport(data);
}

export async function getSharedReport(id: string, token: string) {
  if (!reportIdSchema.safeParse(id).success || !shareTokenSchema.safeParse(token).success) {
    throw new AppError('not_found', 'Shared report link is malformed');
  }
  const { data, error } = await supabase
    .rpc('resolve_report_share_link', { p_report_id: id, p_token: token })
    .maybeSingle();
  if (error) throw toAppError(error);
  if (!data) throw new AppError('not_found', 'Shared report link is not valid');
  return toReport({ ...data, owner_id: null, pdf_path: null, last_error_code: null });
}

const savedWalkRouteSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('unavailable') }),
  z.object({
    status: z.literal('ready'),
    polyline6: z
      .string()
      .min(4)
      .max(32768)
      .regex(/^[?-~]+$/u),
  }),
]);

function throwSavedWalkRouteError(message: string): never {
  const error = new AppError('unknown', message);
  logger.error(error);
  throw error;
}

export async function requestSavedWalkRoute(
  reportId: string,
  category: string,
  shareToken: string | undefined,
  signal: AbortSignal,
) {
  const { data, error } = await supabase
    .rpc('request_saved_report_walk_route', {
      p_report_id: reportId,
      p_category_key: category,
      ...(shareToken === undefined ? {} : { p_token: shareToken }),
    })
    .abortSignal(signal);
  if (error) {
    const appError = toAppError(error);
    if (appError.code === 'unknown' && !signal.aborted) {
      throwSavedWalkRouteError('Saved walk route request failed');
    }
    throw appError;
  }
  if (data === null) return { status: 'unavailable' } as const;
  const parsed = savedWalkRouteSchema.safeParse(data);
  if (!parsed.success) throwSavedWalkRouteError('Saved walk route response is invalid');
  return parsed.data;
}

export async function listMyReports(ownerId: string, page = 0) {
  const from = page * MY_REPORTS_PAGE_SIZE;
  const { data, error, count } = await supabase
    .from('online_reports')
    .select(MY_REPORT_COLUMNS, { count: 'exact' })
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + MY_REPORTS_PAGE_SIZE - 1);
  if (error) throw toAppError(error);
  return { items: data.map(withRetrying), total: count ?? data.length };
}

export async function hasUnlimitedSmartCheck(userId: string) {
  const { data, error } = await supabase
    .from('smartcheck_unlimited_accounts')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw toAppError(error);
  return data !== null;
}

const onlineCoverageSchema = z.union([
  z.object({ covered: z.literal(true), reason: z.null() }),
  z.object({
    covered: z.literal(false),
    reason: z.enum(['location_invalid', 'outside_coverage', 'no_ready_snapshot']),
  }),
]);

export type OnlineCoverage = z.infer<typeof onlineCoverageSchema>;

export type CoverageRefusal = Extract<OnlineCoverage, { covered: false }>['reason'];

export async function checkOnlineCoverage([lng, lat]: LngLat): Promise<OnlineCoverage> {
  const { data, error } = await supabase
    .rpc('check_online_coverage', { p_lat: lat, p_lng: lng })
    .single();
  if (error) throw toAppError(error);
  const parsed = onlineCoverageSchema.safeParse(data);
  if (!parsed.success) {
    throw new AppError('unknown', 'Online coverage does not match its schema');
  }
  return parsed.data;
}

export async function createOnlineReport(order: CheckOrder, requestId: string) {
  const { data, error } = await supabase.rpc('create_online_report', {
    p_address_text: order.address,
    p_latitude: order.latitude,
    p_longitude: order.longitude,
    p_locale: order.locale,
    p_declared_rooms: order.rooms,
    p_declared_area_m2: order.area,
    p_declared_floor: order.floor,
    p_declared_building_floors: order.floors,
    p_declared_has_elevator: order.elevator === undefined ? undefined : order.elevator === 'yes',
    p_declared_construction_year: order.year,
    p_request_id: requestId,
  });
  if (error) throw toAppError(error, CREATE_REPORT_REASONS);
  return data;
}

const SHARE_LINK_COLUMNS = 'id, expires_at, created_at' as const;

const PDF_POLL_MS = 3_000;
const PDF_WAIT_MS = 3 * 60_000;
const reportPdfResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
    downloadPath: z.string().startsWith('/storage/v1/object/sign/online-report-pdfs/'),
  }),
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('unavailable') }),
]) satisfies z.ZodType<ReportPdfResponse>;

export async function getActiveShareLink(reportId: string) {
  const { data, error } = await supabase
    .from('report_share_links')
    .select(SHARE_LINK_COLUMNS)
    .eq('online_report_id', reportId)
    .is('revoked_at', null)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw toAppError(error);
  return data;
}

export async function createShareLink({
  reportId,
  expiresInDays,
}: {
  reportId: string;
  expiresInDays: number | null;
}) {
  const { data, error } = await supabase.rpc('create_report_share_link', {
    p_report_id: reportId,
    p_expires_in_days: expiresInDays ?? undefined,
  });
  if (error) throw toAppError(error);
  return data;
}

export async function revokeShareLink(reportId: string) {
  const { error } = await supabase.rpc('revoke_report_share_link', { p_report_id: reportId });
  if (error) throw toAppError(error);
}

export async function getReportPdfUrl(body: ReportPdfRequest) {
  const signal = AbortSignal.timeout(PDF_WAIT_MS);
  while (!signal.aborted) {
    const response = await supabase.functions.invoke<unknown>('shared-report-pdf', {
      body,
      signal,
    });
    const error: unknown = response.error;
    if (error) throw toAppError(error);
    const parsed = reportPdfResponseSchema.safeParse(response.data);
    if (!parsed.success) {
      throw new AppError('unknown', 'Report PDF response does not match its schema');
    }
    if (parsed.data.status === 'ready') {
      return new URL(parsed.data.downloadPath, env.VITE_SUPABASE_URL).href;
    }
    if (parsed.data.status === 'unavailable') break;
    await new Promise<void>((resolve) => window.setTimeout(resolve, PDF_POLL_MS));
  }
  throw new AppError('unknown', 'Report PDF preparation did not complete');
}
