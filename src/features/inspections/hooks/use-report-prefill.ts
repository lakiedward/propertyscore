import { useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect } from 'react';
import { inspectionQueries } from '../api/inspections.queries';
import { useBookingStore } from '../booking.store';
import { reportPrefillOf } from '../inspection.utils';

const route = getRouteApi('/_site/inspection/');

export function useReportPrefill(userId: string | undefined): boolean {
  const { report: reportId } = route.useSearch();
  const navigate = route.useNavigate();
  const startNewHome = useBookingStore((state) => state.startNewHome);
  const claimFor = useBookingStore((state) => state.claimFor);
  const ownerId = useBookingStore((state) => state.ownerId);
  const isForeignDraft = userId !== undefined && ownerId !== userId;
  const report = useQuery({
    ...inspectionQueries.reportHome(reportId ?? '', userId ?? ''),
    enabled: userId !== undefined && reportId !== undefined,
    retry: false,
  });
  const isSettled = report.isSuccess || report.isError;

  useEffect(() => {
    if (userId !== undefined) {
      claimFor(userId);
    }
  }, [userId, claimFor]);

  useEffect(() => {
    if (reportId === undefined || !isSettled || isForeignDraft) {
      return;
    }
    const prefill = report.data ? reportPrefillOf(report.data) : null;
    if (prefill) {
      startNewHome(prefill);
    }
    void navigate({ search: { step: 1 }, replace: true });
  }, [reportId, isSettled, isForeignDraft, report.data, startNewHome, navigate]);

  return isForeignDraft || (userId !== undefined && reportId !== undefined);
}
