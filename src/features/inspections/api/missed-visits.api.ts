import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import type {
  CancelledInspection,
  MissedInspection,
  MissedVisitCode,
  StartedWork,
} from '../inspection.types';
import { isBeforeLateWindow } from '../late-cancellations.utils';

const CANCELLED_PAGE_SIZE = 20;

const RECENT_PAGE_SIZE = 100;

export async function listMissedInspections() {
  const { data, error } = await supabase.rpc('admin_missed_inspections', {});
  if (error) throw toAppError(error);
  const rows: readonly MissedInspection[] = data;
  return rows;
}

export async function listCancelledInspections(offset: number, limit = CANCELLED_PAGE_SIZE) {
  const { data, error } = await supabase.rpc('admin_cancelled_inspections', {
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw toAppError(error);
  const items: readonly CancelledInspection[] = data;
  return { items, total: items[0]?.total_count ?? 0 };
}

export async function listRecentlyCancelledInspections() {
  const now = new Date();
  const recent = new Map<string, CancelledInspection>();
  for (let offset = 0; ; offset += RECENT_PAGE_SIZE) {
    const { items, total } = await listCancelledInspections(offset, RECENT_PAGE_SIZE);
    for (const visit of items) {
      recent.set(visit.id, visit);
    }
    const oldest = items.at(-1);
    if (!oldest || isBeforeLateWindow(oldest.cancelled_at, now) || offset + items.length >= total) {
      return [...recent.values()];
    }
  }
}

export async function getVisitState(inspectionId: string) {
  const { data, error } = await supabase
    .from('inspections')
    .select('status, inspector_id')
    .eq('id', inspectionId)
    .single()
    .retry(false);
  if (error) throw toAppError(error);
  return data;
}

export async function getStartedWork(inspectionId: string): Promise<StartedWork> {
  const [answers, media] = await Promise.all([
    supabase
      .from('inspection_answers')
      .select('question_id', { count: 'exact', head: true })
      .eq('inspection_id', inspectionId)
      .not('answer', 'is', null),
    supabase
      .from('inspection_media')
      .select('id', { count: 'exact', head: true })
      .eq('inspection_id', inspectionId),
  ]);
  const error = answers.error ?? media.error;
  if (error) throw toAppError(error);
  if (answers.count === null || media.count === null) {
    throw toAppError(new Error('Started work was not counted'));
  }
  return { answers: answers.count, files: media.count };
}

export async function resolveMissedInspection({
  inspectionId,
  code,
  reason,
  startsAt,
}: {
  inspectionId: string;
  code: MissedVisitCode;
  reason: string;
  startsAt: string | null;
}) {
  const { error } = await supabase.rpc('resolve_missed_inspection', {
    p_inspection_id: inspectionId,
    p_code: code,
    ...(reason === '' ? {} : { p_reason: reason }),
    ...(startsAt === null ? {} : { p_starts_at: startsAt }),
  });
  if (error) throw toAppError(error);
  if (startsAt === null) {
    return { hasInspector: null };
  }
  const hasInspector = await getVisitState(inspectionId).then(
    (visit) => visit.inspector_id !== null,
    () => null,
  );
  return { hasInspector };
}
