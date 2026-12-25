import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { inspectionQueries } from '@/features/inspections';
import { isAppError } from '@/lib/errors';
import type { WorkspaceInspection } from '../field-inspection.types';
import {
  MAX_RECORDED_CALLS,
  type DoorRecords,
  type NoAccessReason,
  type ToldBy,
  type UnsentCall,
} from '../no-access.types';
import { callsStillUnsent, isMarkedWithoutAccess } from '../no-access.utils';
import { fieldInspectionQueries } from './field-inspection.queries';
import { recordArrival, recordCall, reportNoAccess, withdrawNoAccess } from './no-access.api';
import { reloadVisit, type ReloadedVisit } from './visit-reload';

type ChangedVisit = Exclude<ReloadedVisit, { kind: 'unchanged' } | { kind: 'unknown' }>;

type Rejected = { kind: 'rejected'; error: unknown };

export type ArrivalOutcome =
  { kind: 'saved'; recordedAt: string } | { kind: 'unsent'; at: string } | ChangedVisit | Rejected;

export type CallOutcome =
  { kind: 'saved' | 'unsent'; unsent: readonly UnsentCall[] } | ChangedVisit | Rejected;

export type ReportOutcome =
  { kind: 'reported' } | { kind: 'notSent' } | { kind: 'unknown' } | ChangedVisit | Rejected;

export type WithdrawOutcome =
  { kind: 'withdrawn' } | { kind: 'notSent' } | { kind: 'unknown' } | ChangedVisit | Rejected;

export type ReportInput = {
  reason: NoAccessReason;
  toldBy: ToldBy | null;
  correctedArrival: string | null;
  note: string;
  records: DoorRecords;
  wasUnknown: boolean;
};

const NO_ACCESS_KEY = ['field-inspection', 'no-access'] as const;

export function noAccessKey(inspectionId: string) {
  return [...NO_ACCESS_KEY, inspectionId];
}

function isUncertain(error: unknown) {
  return !isAppError(error) || error.code === 'network' || error.code === 'unknown';
}

function updateVisit(
  queryClient: QueryClient,
  inspectionId: string,
  changes: Partial<WorkspaceInspection>,
) {
  queryClient.setQueryData(
    fieldInspectionQueries.workspace(inspectionId).queryKey,
    (current) => current && { ...current, inspection: { ...current.inspection, ...changes } },
  );
}

async function reloadAfterMark(queryClient: QueryClient, inspection: WorkspaceInspection) {
  void queryClient.invalidateQueries({ queryKey: inspectionQueries.agendaAll() });
  await reloadVisit(queryClient, inspection);
}

export function useRecordArrival(inspection: WorkspaceInspection) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: noAccessKey(inspection.id),
    networkMode: 'always',
    meta: { silent: true },
    mutationFn: async (): Promise<ArrivalOutcome> => {
      const at = new Date().toISOString();
      try {
        const recordedAt = await recordArrival(inspection.id);
        updateVisit(queryClient, inspection.id, {
          arrival_recorded_at: recordedAt,
          arrived_at: inspection.arrived_at ?? recordedAt,
        });
        return { kind: 'saved', recordedAt };
      } catch (error) {
        const visit = await reloadVisit(queryClient, inspection);
        if (visit.kind === 'unknown') {
          return isUncertain(error) ? { kind: 'unsent', at } : { kind: 'rejected', error };
        }
        if (visit.kind !== 'unchanged') {
          return visit;
        }
        if (visit.inspection.arrival_recorded_at !== null) {
          return { kind: 'saved', recordedAt: visit.inspection.arrival_recorded_at };
        }
        return isUncertain(error) ? { kind: 'unsent', at } : { kind: 'rejected', error };
      }
    },
  });
}

export function useRecordCall(inspection: WorkspaceInspection) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: noAccessKey(inspection.id),
    networkMode: 'always',
    meta: { silent: true },
    mutationFn: async (pending: readonly UnsentCall[]): Promise<CallOutcome> => {
      const at = new Date().toISOString();
      let known: readonly string[] = inspection.call_times ?? [];
      let unsent = pending;
      if (pending.some((call) => call.isUnsure)) {
        const before = await reloadVisit(queryClient, inspection);
        if (before.kind === 'unknown') {
          return { kind: 'unsent', unsent: [...pending, { at, known, isUnsure: false }] };
        }
        if (before.kind !== 'unchanged') {
          return before;
        }
        known = before.inspection.call_times ?? [];
        unsent = callsStillUnsent(pending, known).map((call) => ({ ...call, isUnsure: false }));
      }
      try {
        updateVisit(queryClient, inspection.id, { call_times: await recordCall(inspection.id) });
        return { kind: 'saved', unsent };
      } catch (error) {
        const visit = await reloadVisit(queryClient, inspection);
        if (visit.kind === 'unknown') {
          return isUncertain(error)
            ? { kind: 'unsent', unsent: [...unsent, { at, known, isUnsure: true }] }
            : { kind: 'rejected', error };
        }
        if (visit.kind !== 'unchanged') {
          return visit;
        }
        if (!isUncertain(error)) {
          return { kind: 'rejected', error };
        }
        return (visit.inspection.call_times ?? []).some((time) => !known.includes(time))
          ? { kind: 'saved', unsent }
          : { kind: 'unsent', unsent: [...unsent, { at, known, isUnsure: false }] };
      }
    },
  });
}

export function useReportNoAccess(inspection: WorkspaceInspection) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: noAccessKey(inspection.id),
    networkMode: 'always',
    meta: { silent: true },
    mutationFn: async (input: ReportInput): Promise<ReportOutcome> => {
      const before = await reloadVisit(queryClient, inspection);
      if (before.kind === 'unknown') {
        return { kind: input.wasUnknown ? 'unknown' : 'notSent' };
      }
      if (before.kind !== 'unchanged') {
        return before;
      }
      if (isMarkedWithoutAccess(before.inspection)) {
        void queryClient.invalidateQueries({ queryKey: inspectionQueries.agendaAll() });
        return { kind: 'reported' };
      }
      const recorded = before.inspection.call_times ?? [];
      try {
        await reportNoAccess({
          inspectionId: inspection.id,
          reason: input.reason,
          toldBy: input.toldBy,
          arrivedAt:
            input.correctedArrival ??
            (before.inspection.arrived_at === null ? input.records.arrivedAt : null),
          callTimes: callsStillUnsent(input.records.calls, recorded)
            .slice(0, Math.max(0, MAX_RECORDED_CALLS - recorded.length))
            .map((call) => call.at),
          note: input.note,
        });
        updateVisit(queryClient, inspection.id, {
          access_reported_at: new Date().toISOString(),
          access_reason: input.reason,
        });
        await reloadAfterMark(queryClient, inspection);
        return { kind: 'reported' };
      } catch (error) {
        const after = await reloadVisit(queryClient, inspection);
        if (after.kind === 'unknown') {
          return isUncertain(error) ? { kind: 'unknown' } : { kind: 'rejected', error };
        }
        if (after.kind !== 'unchanged') {
          return after;
        }
        if (isMarkedWithoutAccess(after.inspection)) {
          void queryClient.invalidateQueries({ queryKey: inspectionQueries.agendaAll() });
          return { kind: 'reported' };
        }
        return isUncertain(error) ? { kind: 'notSent' } : { kind: 'rejected', error };
      }
    },
  });
}

export function useWithdrawNoAccess(inspection: WorkspaceInspection) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: noAccessKey(inspection.id),
    networkMode: 'always',
    meta: { silent: true },
    mutationFn: async (): Promise<WithdrawOutcome> => {
      try {
        await withdrawNoAccess(inspection.id);
        updateVisit(queryClient, inspection.id, { access_reported_at: null, access_reason: null });
        await reloadAfterMark(queryClient, inspection);
        return { kind: 'withdrawn' };
      } catch (error) {
        const visit = await reloadVisit(queryClient, inspection);
        if (visit.kind === 'unknown') {
          return isUncertain(error) ? { kind: 'unknown' } : { kind: 'rejected', error };
        }
        if (visit.kind !== 'unchanged') {
          return visit;
        }
        if (!isMarkedWithoutAccess(visit.inspection)) {
          void queryClient.invalidateQueries({ queryKey: inspectionQueries.agendaAll() });
          return { kind: 'withdrawn' };
        }
        return isUncertain(error) ? { kind: 'notSent' } : { kind: 'rejected', error };
      }
    },
  });
}
