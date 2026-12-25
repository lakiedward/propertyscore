import type {
  AwaitingInspection,
  CancelledInspection,
  MissedInspection,
  VisitDecision,
} from '@/features/inspections';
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

const NO_MARK = {
  arrival_recorded_at: null,
  arrived_at: null,
  call_times: null,
  access_reported_at: null,
  access_reason: null,
  told_by: null,
  access_note: null,
};

export function buildMissedInspection(overrides: Partial<MissedInspection> = {}): MissedInspection {
  return {
    ...buildVisit(),
    status: 'scheduled',
    access_name: 'Ion Țurcanu',
    access_phone: '+40722000003',
    inspector_id: null,
    former_inspector_name: null,
    ...NO_MARK,
    is_late_arrival: null,
    previous_no_access_at: null,
    reported_by_name: null,
    ...overrides,
  };
}

export function buildMarkedInspection(overrides: Partial<MissedInspection> = {}): MissedInspection {
  return buildMissedInspection({
    status: 'inspector_assigned',
    inspector_id: 'a0000000-0000-4000-8000-000000000005',
    inspector_name: 'Mihai Dobre',
    reported_by_name: 'Mihai Dobre',
    arrived_at: bucharestDaysFromToday(-1, 13, 58).toISOString(),
    call_times: [
      bucharestDaysFromToday(-1, 14, 2).toISOString(),
      bucharestDaysFromToday(-1, 14, 9).toISOString(),
    ],
    access_reported_at: bucharestDaysFromToday(-1, 14, 16).toISOString().replace('Z', '123+00:00'),
    access_reason: 'nobody_answers',
    is_late_arrival: false,
    ...overrides,
  });
}

export function buildAwaitingInspection(
  overrides: Partial<AwaitingInspection> = {},
): AwaitingInspection {
  const { id, number, starts_at, address_text, city_id, city_name, client_name, client_phone } =
    buildVisit();
  return {
    id,
    number,
    starts_at,
    address_text,
    city_id,
    city_name,
    client_name,
    client_phone,
    outcome_id: `e4000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`,
    outcome: 'no_access_client',
    is_counted: true,
    reason: null,
    decided_at: bucharestDaysFromToday(-1, 17).toISOString(),
    decided_by_name: 'Admin Unu',
    informed_at: null,
    is_informed_by_phone: null,
    choose_by: null,
    is_overdue: false,
    inspector_name: 'Mihai Dobre',
    ...overrides,
  };
}

export function buildVisitDecision(overrides: Partial<VisitDecision> = {}): VisitDecision {
  sequence += 1;
  return {
    ...NO_MARK,
    id: `e5000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`,
    outcome: 'no_access_client',
    is_counted: true,
    reason: null,
    visit_starts_at: bucharestDaysFromToday(-1, 14).toISOString(),
    decided_at: bucharestDaysFromToday(-1, 17).toISOString(),
    decided_by_name: 'Admin Unu',
    informed_at: null,
    inspector_name: 'Mihai Dobre',
    late_call_at: null,
    late_agreed_start: null,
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
