import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { AdminReport, AdminReportFilters } from '../smart-check-admin.types';
import {
  getAdminReportCounts,
  listAdminReports,
  listUnlimitedAccounts,
  retryAdminReport,
  setUnlimitedAccess,
  type AdminReportsCursor,
} from './smart-check-admin.api';

export const smartCheckAdminQueries = {
  all: () => ['smart-check-admin'] as const,
  reportLists: () => [...smartCheckAdminQueries.all(), 'reports'] as const,
  reports: (filters: AdminReportFilters) =>
    infiniteQueryOptions({
      queryKey: [...smartCheckAdminQueries.reportLists(), filters],
      queryFn: ({ pageParam }) => listAdminReports(filters, pageParam),
      initialPageParam: null as AdminReportsCursor | null,
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    }),
  counts: () =>
    queryOptions({
      queryKey: [...smartCheckAdminQueries.all(), 'counts'],
      queryFn: getAdminReportCounts,
    }),
  access: () =>
    queryOptions({
      queryKey: [...smartCheckAdminQueries.all(), 'access'],
      queryFn: listUnlimitedAccounts,
    }),
};

export function useRetryAdminReport(onRetried: (report: AdminReport) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (report: AdminReport) => retryAdminReport(report.id),
    meta: { silent: true },
    onSuccess: (_, report) => {
      onRetried(report);
      return Promise.all(
        [smartCheckAdminQueries.reportLists(), smartCheckAdminQueries.counts().queryKey].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      );
    },
  });
}

export function useSetUnlimitedAccess() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setUnlimitedAccess,
    meta: { silent: true },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: smartCheckAdminQueries.access().queryKey }),
  });
}
