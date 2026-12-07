import type { AdminReport } from '@/features/smart-check-admin';

let sequence = 0;

export function buildAdminReport(overrides: Partial<AdminReport> = {}): AdminReport {
  sequence += 1;
  return {
    id: `e1000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`,
    number: 100 + sequence,
    status: 'failed',
    is_stuck: false,
    is_retrying: false,
    can_retry: true,
    error_code: 'upstream_unavailable',
    last_error_code: 'upstream_unavailable',
    last_error_at: '2026-12-05T10:12:00.000Z',
    generation_attempts: 3,
    address_text: 'Strada Arieș 9, Timișoara',
    city_name: 'Timișoara',
    owner_email: 'ana.ro@example.test',
    overall_score: null,
    snapshot_id: null,
    created_at: '2026-12-05T10:00:00.000Z',
    updated_at: '2026-12-05T10:12:00.000Z',
    generated_at: null,
    admin_retried_at: null,
    admin_retried_by_email: null,
    ...overrides,
  };
}
