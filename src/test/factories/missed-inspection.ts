import type { CancelledInspection, MissedInspection } from '@/features/inspections';
import { bucharestDaysFromToday } from '@/test/bucharest-date';

let sequence = 0;

function buildVisit() {
  sequence += 1;
  return {
    id: `d4000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`,
    number: 1400 + sequence,
    starts_at: bucharestDaysFromToday(-1, 14).toISOString(),
    ends_at: bucharestDaysFromToday(-1, 16).toISOString(),
    address_text: 'Strada Memorandului 9',
    city_id: 'c4000000-0000-4000-8000-000000000001',
    city_name: 'Timișoara',
    client_name: 'Ion Țurcanu',
    client_phone: '+40722000003',
    inspector_name: null,
  };
}

export function buildMissedInspection(overrides: Partial<MissedInspection> = {}): MissedInspection {
  return {
    ...buildVisit(),
    status: 'scheduled',
    access_name: 'Ion Țurcanu',
    access_phone: '+40722000003',
    inspector_id: null,
    former_inspector_name: null,
    ...overrides,
  };
}

export function buildCancelledInspection(
  overrides: Partial<CancelledInspection> = {},
): CancelledInspection {
  return {
    ...buildVisit(),
    started_at: null,
    inspector_phone: null,
    cancel_code: 'other',
    cancel_reason: null,
    cancelled_by_name: null,
    cancelled_at: bucharestDaysFromToday(-1, 17).toISOString(),
    total_count: 1,
    ...overrides,
  };
}
