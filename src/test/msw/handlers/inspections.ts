import { http, HttpResponse } from 'msw';
import type {
  AdminInspection,
  AgendaInspection,
  AwaitingInspection,
  CancelledInspection,
  MissedInspection,
  VisitDecision,
  MyInspection,
} from '@/features/inspections';
import { supabaseUrl } from '../supabase-url';

export const TIMISOARA_ID = 'c4000000-0000-4000-8000-000000000001';

export function agendaResponse(inspections: readonly AgendaInspection[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/inspector_agenda'), () =>
    HttpResponse.json(inspections),
  );
}

export function bookablePropertiesResponse(rows: readonly Record<string, unknown>[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/my_bookable_properties'), () =>
    HttpResponse.json(rows),
  );
}

export function slotsResponse(
  rows: readonly { starts_at: string; working: number; free: number }[],
) {
  return http.post(supabaseUrl('/rest/v1/rpc/inspection_slots'), () => HttpResponse.json(rows));
}

export function myInspectionsResponse(rows: readonly MyInspection[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/my_inspections'), () => HttpResponse.json(rows));
}

export const MIHAI_ID = 'a0000000-0000-4000-8000-000000000005';

export function adminInspectionsResponse(rows: readonly AdminInspection[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/admin_inspections'), async ({ request }) => {
    const body = (await request.json()) as { p_unassigned_only?: boolean };
    return HttpResponse.json(
      body.p_unassigned_only ? rows.filter((row) => row.inspector_id === null) : rows,
    );
  });
}

export function missedInspectionsResponse(rows: readonly MissedInspection[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/admin_missed_inspections'), () =>
    HttpResponse.json(rows),
  );
}

export function awaitingInspectionsResponse(rows: readonly AwaitingInspection[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/admin_awaiting_inspections'), () =>
    HttpResponse.json(rows),
  );
}

export function visitDecisionsResponse(rows: readonly VisitDecision[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/admin_visit_outcomes'), () => HttpResponse.json(rows));
}

export function cancelledInspectionsResponse(rows: readonly CancelledInspection[]) {
  return http.post(supabaseUrl('/rest/v1/rpc/admin_cancelled_inspections'), async ({ request }) => {
    const { p_limit, p_offset } = (await request.json()) as { p_limit: number; p_offset: number };
    return HttpResponse.json(
      rows.slice(p_offset, p_offset + p_limit).map((row) => ({ ...row, total_count: rows.length })),
    );
  });
}

export function visitStateResponse(
  status: string,
  inspectorId: string | null = null,
  startsAt = new Date().toISOString(),
) {
  return http.get(supabaseUrl('/rest/v1/inspections'), () =>
    HttpResponse.json({ status, inspector_id: inspectorId, starts_at: startsAt }),
  );
}

export function startedWorkResponse(answers: number, files: number) {
  const counted = (table: string, count: number) =>
    http.head(
      supabaseUrl(`/rest/v1/${table}`),
      () => new HttpResponse(null, { headers: { 'content-range': `*/${String(count)}` } }),
    );
  return [counted('inspection_answers', answers), counted('inspection_media', files)];
}

export const inspectionHandlers = [
  missedInspectionsResponse([]),
  awaitingInspectionsResponse([]),
  visitDecisionsResponse([]),
  cancelledInspectionsResponse([]),
  visitStateResponse('scheduled'),
  http.post(
    supabaseUrl('/rest/v1/rpc/resolve_visit'),
    () => new HttpResponse(null, { status: 204 }),
  ),
  adminInspectionsResponse([]),
  http.post(supabaseUrl('/rest/v1/rpc/admin_inspectors'), () =>
    HttpResponse.json([
      {
        user_id: MIHAI_ID,
        full_name: 'Mihai Dobre',
        phone: '+40722000005',
        city_id: TIMISOARA_ID,
        city_name: 'Timișoara',
        is_active: true,
      },
    ]),
  ),
  http.get(supabaseUrl('/rest/v1/inspector_exceptions'), () => HttpResponse.json([])),
  http.post(
    supabaseUrl('/rest/v1/rpc/assign_inspector'),
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.post(
    supabaseUrl('/rest/v1/rpc/unassign_inspector'),
    () => new HttpResponse(null, { status: 204 }),
  ),
  myInspectionsResponse([]),
  http.post(supabaseUrl('/rest/v1/rpc/inspection_history'), () =>
    HttpResponse.json([
      {
        kind: 'booked',
        actor_name: 'Ion Țurcanu',
        details: {},
        created_at: '2026-11-18T09:00:00.000Z',
      },
    ]),
  ),
  http.post(
    supabaseUrl('/rest/v1/rpc/reschedule_inspection'),
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.post(
    supabaseUrl('/rest/v1/rpc/cancel_inspection'),
    () => new HttpResponse(null, { status: 204 }),
  ),
  agendaResponse([]),
  bookablePropertiesResponse([]),
  slotsResponse([]),
  http.post(supabaseUrl('/rest/v1/rpc/inspection_cities'), () =>
    HttpResponse.json([
      {
        id: TIMISOARA_ID,
        slug: 'timisoara',
        name: 'Timișoara',
        latitude: 45.7558,
        longitude: 21.229,
        has_inspectors: true,
      },
      {
        id: 'c4000000-0000-4000-8000-000000000009',
        slug: 'brasov',
        name: 'Brașov',
        latitude: 45.6427,
        longitude: 25.5887,
        has_inspectors: false,
      },
    ]),
  ),
  http.post(supabaseUrl('/rest/v1/rpc/book_inspection'), () =>
    HttpResponse.json({ id: 'd1000000-0000-4000-8000-000000000099', number: 1099 }),
  ),
];
