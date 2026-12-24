import {
  infiniteQueryOptions,
  queryOptions,
  skipToken,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  checkOnlineCoverage,
  createOnlineReport,
  createShareLink,
  getActiveShareLink,
  getReport,
  getReportPdfUrl,
  getSharedReport,
  hasUnlimitedSmartCheck,
  listMyReports,
  requestSavedWalkRoute,
  revokeShareLink,
} from './smart-check.api';
import { sendOrder, type OrderAttempt } from '../order-request';
import type { CheckOrder } from '../smart-check.schemas';

const GENERATING_REFRESH_MS = 5_000;
const SAVED_WALK_ROUTE_REFRESH_MS = 1_500;
const IN_PROGRESS_STATUSES = new Set(['queued', 'generating']);

export const smartCheckQueries = {
  all: () => ['smart-check'] as const,
  reports: () => [...smartCheckQueries.all(), 'reports'] as const,
  myReports: (ownerId: string) =>
    infiniteQueryOptions({
      queryKey: [...smartCheckQueries.reports(), 'mine', ownerId],
      queryFn: ({ pageParam }) => listMyReports(ownerId, pageParam),
      initialPageParam: 0,
      getNextPageParam: (lastPage, pages) => {
        const loaded = pages.reduce((count, page) => count + page.items.length, 0);
        return loaded < lastPage.total ? pages.length : undefined;
      },
      refetchInterval: (query) =>
        query.state.data?.pages.some((page) =>
          page.items.some((report) => IN_PROGRESS_STATUSES.has(report.status)),
        )
          ? GENERATING_REFRESH_MS
          : false,
    }),
  report: (id: string, refreshMs: number | false = GENERATING_REFRESH_MS) =>
    queryOptions({
      queryKey: [...smartCheckQueries.reports(), 'detail', id],
      queryFn: () => getReport(id),
      refetchInterval: (query) =>
        IN_PROGRESS_STATUSES.has(query.state.data?.status ?? '') ? refreshMs : false,
    }),
  sharedReport: (id: string, token: string) =>
    queryOptions({
      queryKey: [...smartCheckQueries.reports(), 'shared', id, token],
      queryFn: () => getSharedReport(id, token),
    }),
  savedWalkRoute: (id: string, category: string | null, shareToken?: string) =>
    queryOptions({
      queryKey: [...smartCheckQueries.reports(), 'saved-walk-route', id, category, shareToken],
      queryFn:
        category === null
          ? skipToken
          : ({ signal }) => requestSavedWalkRoute(id, category, shareToken, signal),
      staleTime: (query) =>
        shareToken === undefined && query.state.data?.status === 'ready' ? Infinity : 0,
      ...(shareToken === undefined ? {} : { gcTime: 0 }),
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false,
      refetchInterval: (query) =>
        query.state.status === 'success' && query.state.data?.status === 'pending'
          ? SAVED_WALK_ROUTE_REFRESH_MS
          : false,
    }),
  shareLink: (reportId: string) =>
    queryOptions({
      queryKey: [...smartCheckQueries.reports(), 'share-link', reportId],
      queryFn: () => getActiveShareLink(reportId),
    }),
  unlimitedAccess: (userId: string | null) =>
    queryOptions({
      queryKey: [...smartCheckQueries.all(), 'unlimited', userId],
      queryFn: userId === null ? skipToken : () => hasUnlimitedSmartCheck(userId),
    }),
};

export function useCheckOnlineCoverage() {
  return useMutation({
    mutationFn: checkOnlineCoverage,
    meta: { silent: true },
  });
}

export function useCreateOnlineReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ attempt, order }: { attempt: OrderAttempt; order: CheckOrder }) =>
      sendOrder(attempt, (requestId) => createOnlineReport(order, requestId)),
    meta: { silent: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: smartCheckQueries.reports() }),
  });
}

export function useReportPdfUrl() {
  return useMutation({
    mutationFn: getReportPdfUrl,
    meta: { silent: true },
  });
}

export function useCreateShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createShareLink,
    meta: { silent: true },
    onSuccess: (_token, { reportId }) =>
      queryClient.invalidateQueries({ queryKey: smartCheckQueries.shareLink(reportId).queryKey }),
  });
}

export function useRevokeShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeShareLink,
    meta: { silent: true },
    onSuccess: (_result, reportId) =>
      queryClient.invalidateQueries({ queryKey: smartCheckQueries.shareLink(reportId).queryKey }),
  });
}
