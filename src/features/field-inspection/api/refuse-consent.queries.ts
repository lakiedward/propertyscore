import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { inspectionQueries, type AgendaInspection } from '@/features/inspections';
import { isAppError } from '@/lib/errors';
import type { WorkspaceInspection } from '../field-inspection.types';
import { forgetSignatureUploads, signatureUploads } from '../signature-uploads';
import { fieldInspectionQueries } from './field-inspection.queries';
import { removeInspectionFiles } from './field-inspection.storage';
import { refuseConsent } from './refuse-consent.api';

type ReloadedVisit =
  | { kind: 'unavailable' }
  | { kind: 'unknown' }
  | { kind: 'started' }
  | { kind: 'moved'; startsAt: string }
  | { kind: 'unchanged' };

export type RefusalOutcome =
  | { kind: 'refused' }
  | { kind: 'rejected'; error: unknown }
  | { kind: 'stuckSignature' }
  | { kind: 'signatureNotDeleted' }
  | Exclude<ReloadedVisit, { kind: 'unchanged' }>
  | { kind: 'notSaved' };

const REFUSE_CONSENT_KEY = ['field-inspection', 'refuse-consent'] as const;

export function refuseConsentKey(inspectionId: string) {
  return [...REFUSE_CONSENT_KEY, inspectionId];
}

async function reloadVisit(
  queryClient: QueryClient,
  { id, starts_at }: WorkspaceInspection,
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
      ? { kind: 'unchanged' }
      : { kind: 'moved', startsAt: inspection.starts_at };
  } catch (error) {
    return { kind: isAppError(error) && error.code === 'not_found' ? 'unavailable' : 'unknown' };
  }
}

export function useRefuseConsent(inspection: WorkspaceInspection) {
  const queryClient = useQueryClient();
  const { id } = inspection;
  return useMutation({
    mutationKey: refuseConsentKey(id),
    networkMode: 'always',
    meta: { silent: true },
    mutationFn: async (note: string): Promise<RefusalOutcome> => {
      const signatures = signatureUploads(id);
      const isDeleteSent =
        signatures.length === 0 ||
        (await removeInspectionFiles(signatures).then(
          () => true,
          () => false,
        ));
      try {
        await refuseConsent({ inspectionId: id, note });
      } catch (error) {
        const reason = isAppError(error) ? error.reason : undefined;
        if (reason === 'signature_not_removed') {
          return { kind: isDeleteSent ? 'stuckSignature' : 'signatureNotDeleted' };
        }
        const isUncertain =
          !isAppError(error) || error.code === 'network' || error.code === 'unknown';
        if (
          !isUncertain &&
          reason !== 'inspection_not_startable' &&
          reason !== 'inspection_not_found'
        ) {
          return { kind: 'rejected', error };
        }
        const visit = await reloadVisit(queryClient, inspection);
        if (visit.kind !== 'unchanged') {
          return visit;
        }
        return isUncertain ? { kind: 'notSaved' } : { kind: 'rejected', error };
      }
      forgetSignatureUploads(id);
      return { kind: 'refused' };
    },
  });
}

export function useForgetVisit(inspectionId: string) {
  const queryClient = useQueryClient();
  return {
    dropFromAgenda: () => {
      queryClient.setQueriesData<readonly AgendaInspection[]>(
        { queryKey: inspectionQueries.agendaAll() },
        (visits) => visits?.filter((visit) => visit.id !== inspectionId),
      );
    },
    reload: () => {
      queryClient.removeQueries({
        queryKey: fieldInspectionQueries.workspace(inspectionId).queryKey,
      });
      void queryClient.invalidateQueries({ queryKey: inspectionQueries.all() });
    },
  };
}
