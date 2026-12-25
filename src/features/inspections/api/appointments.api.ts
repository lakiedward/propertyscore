import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import type { InspectionEvent, MyInspection } from '../inspection.types';

const CHANGE_TIMEOUT_MS = 20_000;

export async function listMyInspections(signal?: AbortSignal) {
  const query = supabase.rpc('my_inspections');
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw toAppError(error);
  const rows: readonly MyInspection[] = data;
  return rows;
}

export async function listInspectionHistory(inspectionId: string) {
  const { data, error } = await supabase.rpc('inspection_history', {
    p_inspection_id: inspectionId,
  });
  if (error) throw toAppError(error);
  const rows: readonly InspectionEvent[] = data;
  return rows;
}

export async function rescheduleInspection({
  inspectionId,
  startsAt,
  asAdmin,
}: {
  inspectionId: string;
  startsAt: string;
  asAdmin: boolean;
}) {
  const { error } = await supabase
    .rpc('reschedule_inspection', {
      p_inspection_id: inspectionId,
      p_starts_at: startsAt,
      p_as_admin: asAdmin,
    })
    .abortSignal(AbortSignal.timeout(CHANGE_TIMEOUT_MS));
  if (error) throw toAppError(error);
}

export async function cancelInspection(inspectionId: string) {
  const { error } = await supabase
    .rpc('cancel_inspection', { p_inspection_id: inspectionId })
    .abortSignal(AbortSignal.timeout(CHANGE_TIMEOUT_MS));
  if (error) throw toAppError(error);
}
