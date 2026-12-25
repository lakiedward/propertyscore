import { AppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import type { AwaitingInspection, DecisionChoice, VisitDecision } from '../inspection.types';
import { getVisitState, listMissedInspections } from './missed-visits.api';

const REQUEST_TIMEOUT_MS = 15_000;

export async function listAwaitingInspections() {
  const { data, error } = await supabase.rpc('admin_awaiting_inspections', {});
  if (error) throw toAppError(error);
  const rows: readonly AwaitingInspection[] = data;
  return rows;
}

export async function listVisitDecisions(inspectionId: string) {
  const { data, error } = await supabase
    .rpc('admin_visit_outcomes', { p_inspection_id: inspectionId })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
  const rows: readonly VisitDecision[] = data;
  return rows;
}

function lateTerms({ lateCallAt, lateAgreedStart }: DecisionChoice) {
  return lateCallAt === null || lateAgreedStart === null
    ? {}
    : { p_late_call_at: lateCallAt, p_late_agreed_start: lateAgreedStart };
}

export async function resolveVisit(
  inspectionId: string,
  accessReportedAt: string | null,
  choice: DecisionChoice,
) {
  const { error } = await supabase
    .rpc('resolve_visit', {
      p_inspection_id: inspectionId,
      p_outcome: choice.outcome,
      ...(accessReportedAt === null ? {} : { p_access_reported_at: accessReportedAt }),
      ...(choice.reason === '' ? {} : { p_reason: choice.reason }),
      ...lateTerms(choice),
    })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
}

export async function correctVisitDecision(decisionId: string, choice: DecisionChoice) {
  const { error } = await supabase
    .rpc('correct_visit_outcome', {
      p_outcome_id: decisionId,
      p_outcome: choice.outcome,
      p_reason: choice.reason,
      ...lateTerms(choice),
    })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
}

export async function dismissNoAccessReport(inspectionId: string, reason: string) {
  const { error } = await supabase
    .rpc('dismiss_no_access_report', {
      p_inspection_id: inspectionId,
      ...(reason === '' ? {} : { p_reason: reason }),
    })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
}

export async function recordClientCall(decisionId: string) {
  const { error } = await supabase
    .rpc('record_client_call', { p_outcome_id: decisionId })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
}

export async function isVisitMarked(inspectionId: string) {
  const missed = await listMissedInspections();
  return missed.some((visit) => visit.id === inspectionId && visit.access_reported_at !== null);
}

export async function requireUnmarked(inspectionId: string) {
  if (await isVisitMarked(inspectionId)) {
    throw new AppError('validation', 'visit_marked', { reason: 'visit_marked' });
  }
}

export async function requireAwaiting(inspectionId: string) {
  const { status } = await getVisitState(inspectionId);
  if (status !== 'awaiting_reschedule') {
    throw new AppError('validation', 'inspection_locked', { reason: 'inspection_locked' });
  }
}
