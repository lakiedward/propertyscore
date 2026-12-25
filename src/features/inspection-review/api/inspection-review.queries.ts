import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { inspectionQueries } from '@/features/inspections';
import type { ReviewTab } from '../inspection-review.types';
import {
  REVIEW_PAGE_SIZE,
  approveInspection,
  getCleanupStatus,
  getInspectionReview,
  getReviewCounts,
  getSignatureUrl,
  listInspectionReviews,
  requestInspectionChanges,
  withdrawInspectionChanges,
} from './inspection-review.api';

const SIGNATURE_STALE_MS = 1_800_000;

export const inspectionReviewQueries = {
  all: () => ['inspection-review'] as const,
  reviews: () => [...inspectionReviewQueries.all(), 'review'] as const,
  counts: () =>
    queryOptions({
      queryKey: [...inspectionReviewQueries.reviews(), 'counts'],
      queryFn: getReviewCounts,
    }),
  list: (tab: ReviewTab) =>
    infiniteQueryOptions({
      queryKey: [...inspectionReviewQueries.reviews(), 'list', tab],
      queryFn: ({ pageParam }) => listInspectionReviews(tab, pageParam),
      initialPageParam: 0,
      getNextPageParam: (lastPage, pages) =>
        pages.length * REVIEW_PAGE_SIZE < lastPage.total ? pages.length : undefined,
    }),
  detail: (inspectionId: string) =>
    queryOptions({
      queryKey: [...inspectionReviewQueries.reviews(), 'detail', inspectionId],
      queryFn: () => getInspectionReview(inspectionId),
    }),
  signature: (inspectionId: string) =>
    queryOptions({
      queryKey: [...inspectionReviewQueries.all(), 'signature', inspectionId],
      queryFn: () => getSignatureUrl(inspectionId),
      staleTime: SIGNATURE_STALE_MS,
    }),
  cleanupStatus: () =>
    queryOptions({
      queryKey: [...inspectionReviewQueries.all(), 'cleanup-status'],
      queryFn: getCleanupStatus,
      staleTime: 0,
    }),
};

function useInvalidateReviews() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: inspectionReviewQueries.reviews() }),
      queryClient.invalidateQueries({ queryKey: inspectionQueries.all() }),
    ]);
}

export function useRequestInspectionChanges() {
  const invalidate = useInvalidateReviews();
  return useMutation({
    mutationFn: ({
      onSent,
      ...input
    }: Parameters<typeof requestInspectionChanges>[0] & { onSent: () => void }) =>
      requestInspectionChanges(input).then(onSent),
    meta: { silent: true },
    onSettled: invalidate,
  });
}

export function useWithdrawInspectionChanges() {
  const invalidate = useInvalidateReviews();
  return useMutation({
    mutationFn: withdrawInspectionChanges,
    meta: { silent: true },
    onSettled: invalidate,
  });
}

export function useApproveInspection() {
  const invalidate = useInvalidateReviews();
  return useMutation({
    mutationFn: approveInspection,
    meta: { silent: true },
    onSettled: invalidate,
  });
}
