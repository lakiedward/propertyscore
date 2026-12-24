import { queryOptions, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { isAppError } from '@/lib/errors';
import type { MyInspection } from '../inspection.types';
import { isSameMoment } from '../slots.utils';
import { cancelInspection, listMyInspections, rescheduleInspection } from './appointments.api';
import { inspectionQueries, useInvalidateBookingChanges } from './inspections.queries';

const READ_TIMEOUT_MS = 15_000;

const CHANGE_KEY = ['inspections', 'change-mine'] as const;

export type MoveResult = 'moved' | 'notMoved' | 'changed' | 'unknown';

export type CancelResult = 'cancelled' | 'notCancelled' | 'unknown';

export type RequestedMove = { startsAt: string; previousStartsAt: string };

type MoveInput = RequestedMove & { isCheck: boolean };

export type UnconfirmedChange = {
  move: RequestedMove | null;
  isCancel: boolean;
  since: number;
};

type UnconfirmedChanges = Partial<Record<string, UnconfirmedChange>>;

export const unconfirmedChangesQuery = () =>
  queryOptions({
    queryKey: [...inspectionQueries.all(), 'unconfirmed-changes'],
    queryFn: (): UnconfirmedChanges => ({}),
    initialData: {},
    staleTime: 'static',
    gcTime: Infinity,
  });

export function moveResult(row: MyInspection | undefined, move: RequestedMove) {
  if (!row || row.status === 'cancelled') {
    return 'changed';
  }
  if (isSameMoment(row.starts_at, move.startsAt)) {
    return 'moved';
  }
  return isSameMoment(row.starts_at, move.previousStartsAt) ? 'notMoved' : 'changed';
}

async function markUnconfirmed(
  queryClient: QueryClient,
  userId: string,
  inspectionId: string,
  change: { move: RequestedMove } | { isCancel: true },
) {
  const { queryKey } = inspectionQueries.mine(userId);
  await queryClient.cancelQueries({ queryKey });
  const readAt = queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0;
  queryClient.setQueryData(
    unconfirmedChangesQuery().queryKey,
    (current: UnconfirmedChanges = {}) => {
      const previous = current[inspectionId];
      const kept =
        previous && previous.since >= readAt ? previous : { move: null, isCancel: false };
      return { ...current, [inspectionId]: { ...kept, ...change, since: Date.now() } };
    },
  );
}

async function showConfirmedChange(
  queryClient: QueryClient,
  userId: string,
  inspectionId: string,
  change: (row: MyInspection) => Partial<MyInspection>,
) {
  const { queryKey } = inspectionQueries.mine(userId);
  await queryClient.cancelQueries({ queryKey });
  const updatedAt = queryClient.getQueryState(queryKey)?.dataUpdatedAt;
  queryClient.setQueryData(
    queryKey,
    (rows) => rows?.map((row) => (row.id === inspectionId ? { ...row, ...change(row) } : row)),
    { updatedAt },
  );
  queryClient.setQueryData(
    unconfirmedChangesQuery().queryKey,
    (current: UnconfirmedChanges = {}) => ({ ...current, [inspectionId]: undefined }),
  );
}

async function readAppointment(queryClient: QueryClient, userId: string, inspectionId: string) {
  const { queryKey } = inspectionQueries.mine(userId);
  const rows = await listMyInspections(AbortSignal.timeout(READ_TIMEOUT_MS));
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, rows);
  return rows.find((row) => row.id === inspectionId);
}

function visitEndAfterMove(row: MyInspection, startsAt: string) {
  const length = new Date(row.ends_at).getTime() - new Date(row.starts_at).getTime();
  return new Date(new Date(startsAt).getTime() + length).toISOString();
}

function isRefusal(error: unknown) {
  return isAppError(error) && error.reason !== undefined;
}

export function useMoveMyInspection(userId: string, inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateBookingChanges();

  const readResult = async (input: MoveInput): Promise<MoveResult> => {
    try {
      return moveResult(await readAppointment(queryClient, userId, inspectionId), input);
    } catch {
      return 'unknown';
    }
  };

  const mutationKey = [...CHANGE_KEY, inspectionId];
  const move = useMutation({
    mutationKey,
    mutationFn: async (input: MoveInput): Promise<MoveResult> => {
      if (input.isCheck) {
        return readResult(input);
      }
      try {
        await rescheduleInspection({ inspectionId, startsAt: input.startsAt, asAdmin: false });
      } catch (error) {
        const result = await readResult(input);
        if (isRefusal(error) && (result === 'notMoved' || result === 'unknown')) {
          throw error;
        }
        if (result === 'unknown') {
          const { startsAt, previousStartsAt } = input;
          await markUnconfirmed(queryClient, userId, inspectionId, {
            move: { startsAt, previousStartsAt },
          });
        }
        return result;
      }
      if ((await readResult(input)) === 'unknown') {
        await showConfirmedChange(queryClient, userId, inspectionId, (row) => ({
          starts_at: input.startsAt,
          ends_at: visitEndAfterMove(row, input.startsAt),
          can_reschedule: false,
          reschedule_until: null,
          reschedule_blocked_by: 'reschedule_already_used',
        }));
      }
      return 'moved';
    },
    networkMode: 'always',
    meta: { silent: true },
    onSettled: () => {
      void invalidate();
    },
  });
  return { ...move, isAlreadySending: () => queryClient.isMutating({ mutationKey }) > 0 };
}

export function useCancelMyInspection(userId: string, inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateBookingChanges();

  const readResult = async (): Promise<CancelResult> => {
    try {
      const row = await readAppointment(queryClient, userId, inspectionId);
      return row?.status === 'cancelled' ? 'cancelled' : 'notCancelled';
    } catch {
      return 'unknown';
    }
  };

  const mutationKey = [...CHANGE_KEY, inspectionId];
  const cancel = useMutation({
    mutationKey,
    mutationFn: async ({ isCheck }: { isCheck: boolean }): Promise<CancelResult> => {
      if (isCheck) {
        return readResult();
      }
      try {
        await cancelInspection(inspectionId);
      } catch (error) {
        const result = await readResult();
        if (isRefusal(error) && result !== 'cancelled') {
          throw error;
        }
        if (result === 'unknown') {
          await markUnconfirmed(queryClient, userId, inspectionId, { isCancel: true });
        }
        return result;
      }
      await showConfirmedChange(queryClient, userId, inspectionId, () => ({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        can_cancel: false,
        can_reschedule: false,
      }));
      return 'cancelled';
    },
    networkMode: 'always',
    meta: { silent: true },
    onSettled: () => {
      void invalidate();
    },
  });
  return { ...cancel, isAlreadySending: () => queryClient.isMutating({ mutationKey }) > 0 };
}
