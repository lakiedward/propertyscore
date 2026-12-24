import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { isAppError } from '@/lib/errors';
import { isSameMoment } from '../slots.utils';
import { cancelInspection, listMyInspections, rescheduleInspection } from './appointments.api';
import { inspectionQueries, useInvalidateBookingChanges } from './inspections.queries';

const READ_TIMEOUT_MS = 15_000;

const CHANGE_KEY = ['inspections', 'change-mine'] as const;

export type MoveResult = 'moved' | 'notMoved' | 'changed' | 'unknown';

export type CancelResult = 'cancelled' | 'notCancelled' | 'unknown';

type MoveInput = {
  startsAt: string;
  previousStartsAt: string;
  isCheck: boolean;
};

async function readAppointment(queryClient: QueryClient, userId: string, inspectionId: string) {
  const { queryKey } = inspectionQueries.mine(userId);
  const rows = await listMyInspections(AbortSignal.timeout(READ_TIMEOUT_MS));
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, rows);
  return rows.find((row) => row.id === inspectionId);
}

function isRefusal(error: unknown) {
  return isAppError(error) && error.reason !== undefined;
}

export function useMoveMyInspection(userId: string, inspectionId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateBookingChanges();

  const readResult = async (input: MoveInput): Promise<MoveResult> => {
    try {
      const row = await readAppointment(queryClient, userId, inspectionId);
      if (!row || row.status === 'cancelled') {
        return 'changed';
      }
      if (isSameMoment(row.starts_at, input.startsAt)) {
        return 'moved';
      }
      return isSameMoment(row.starts_at, input.previousStartsAt) ? 'notMoved' : 'changed';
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
        return result;
      }
      await readResult(input);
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
        return 'cancelled';
      } catch (error) {
        const result = await readResult();
        if (isRefusal(error) && result !== 'cancelled') {
          throw error;
        }
        return result;
      }
    },
    networkMode: 'always',
    meta: { silent: true },
    onSettled: () => {
      void invalidate();
    },
  });
  return { ...cancel, isAlreadySending: () => queryClient.isMutating({ mutationKey }) > 0 };
}
