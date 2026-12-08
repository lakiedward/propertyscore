import { http, HttpResponse } from 'msw';
import { supabaseUrl } from '../supabase-url';

const ADMIN_REPORT_COUNTS = {
  attention: 2,
  queued: 1,
  generating: 0,
  failed: 2,
  ready: 40,
};

export function adminReportsResponse(rows: readonly unknown[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/admin_list_online_reports'), () =>
    HttpResponse.json(rows),
  );
}

export const smartCheckAdminHandlers = [
  http.post(supabaseUrl('/rest/v1/rpc/admin_online_report_counts'), () =>
    HttpResponse.json([ADMIN_REPORT_COUNTS]),
  ),
  adminReportsResponse([]),
  http.post(supabaseUrl('/rest/v1/rpc/list_smartcheck_unlimited_accounts'), () =>
    HttpResponse.json([]),
  ),
];
