import { z } from 'zod';
import { Constants } from '@/lib/supabase/database.types';

export const SMART_CHECK_ADMIN_TABS = ['reports', 'access'] as const;

export const ADMIN_REPORT_FILTERS = [
  'attention',
  'all',
  'queued',
  'generating',
  'ready',
  'failed',
] as const;

export type AdminReportFilter = (typeof ADMIN_REPORT_FILTERS)[number];

export type AdminReportFilters = {
  status: AdminReportFilter;
  search: string;
};

export const MAX_GENERATION_ATTEMPTS = 3;

export const adminReportSchema = z.object({
  id: z.string(),
  number: z.number(),
  status: z.enum(Constants.public.Enums.online_report_status),
  is_stuck: z.boolean(),
  is_retrying: z.boolean(),
  can_retry: z.boolean(),
  error_code: z.string().nullable(),
  last_error_code: z.string().nullable(),
  last_error_at: z.string().nullable(),
  generation_attempts: z.number(),
  address_text: z.string(),
  city_name: z.string().nullable(),
  owner_email: z.string().nullable(),
  overall_score: z.number().nullable(),
  snapshot_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  generated_at: z.string().nullable(),
  admin_retried_at: z.string().nullable(),
  admin_retried_by_email: z.string().nullable(),
});

export type AdminReport = z.infer<typeof adminReportSchema>;

export const adminReportCountsSchema = z.object({
  attention: z.number(),
  queued: z.number(),
  generating: z.number(),
  failed: z.number(),
  ready: z.number(),
});

export type AdminReportCounts = z.infer<typeof adminReportCountsSchema>;

export const unlimitedAccountSchema = z.object({
  user_id: z.string(),
  email: z.string().nullable(),
  full_name: z.string().nullable(),
  granted_at: z.string(),
});

export type UnlimitedAccount = z.infer<typeof unlimitedAccountSchema>;

export type AdminReportState = AdminReport['status'] | 'stuck' | 'retrying';
