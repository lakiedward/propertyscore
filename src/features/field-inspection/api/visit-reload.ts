import type { QueryClient } from '@tanstack/react-query';
import { isAppError } from '@/lib/errors';
import type { WorkspaceInspection } from '../field-inspection.types';
import { fieldInspectionQueries } from './field-inspection.queries';

export type ReloadedVisit =
  | { kind: 'unavailable' }
  | { kind: 'unknown' }
  | { kind: 'started' }
  | { kind: 'moved'; startsAt: string }
  | { kind: 'unchanged'; inspection: WorkspaceInspection };

export async function reloadVisit(
  queryClient: QueryClient,
  { id, starts_at }: Pick<WorkspaceInspection, 'id' | 'starts_at'>,
): Promise<ReloadedVisit> {
  try {
    const { inspection } = await queryClient.query({
      ...fieldInspectionQueries.workspace(id),
      staleTime: 0,
      retry: false,
      networkMode: 'always',
    });
    if (inspection.status === 'cancelled') {
      return { kind: 'unavailable' };
    }
    if (inspection.status !== 'inspector_assigned') {
      return { kind: 'started' };
    }
    return Date.parse(inspection.starts_at) === Date.parse(starts_at)
      ? { kind: 'unchanged', inspection }
      : { kind: 'moved', startsAt: inspection.starts_at };
  } catch (error) {
    return { kind: isAppError(error) && error.code === 'not_found' ? 'unavailable' : 'unknown' };
  }
}
