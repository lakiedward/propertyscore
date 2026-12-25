import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import type { NoAccessReason, ToldBy } from '../no-access.types';

const REQUEST_TIMEOUT_MS = 15_000;

export async function recordArrival(inspectionId: string) {
  const { data, error } = await supabase
    .rpc('record_inspection_arrival', { p_inspection_id: inspectionId })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
  return data;
}

export async function recordCall(inspectionId: string) {
  const { data, error } = await supabase
    .rpc('record_inspection_call', { p_inspection_id: inspectionId })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
  return data;
}

export async function reportNoAccess(input: {
  inspectionId: string;
  reason: NoAccessReason;
  toldBy: ToldBy | null;
  arrivedAt: string | null;
  callTimes: string[];
  note: string;
}) {
  const { error } = await supabase
    .rpc('report_no_access', {
      p_inspection_id: input.inspectionId,
      p_reason: input.reason,
      p_call_times: input.callTimes,
      ...(input.arrivedAt === null ? {} : { p_arrived_at: input.arrivedAt }),
      ...(input.toldBy === null ? {} : { p_told_by: input.toldBy }),
      ...(input.note === '' ? {} : { p_note: input.note }),
    })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
}

export async function withdrawNoAccess(inspectionId: string) {
  const { error } = await supabase
    .rpc('withdraw_no_access_report', { p_inspection_id: inspectionId })
    .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
  if (error) throw toAppError(error);
}
