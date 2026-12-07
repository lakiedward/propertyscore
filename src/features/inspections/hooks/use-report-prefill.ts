import { useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect } from 'react';
import { inspectionQueries } from '../api/inspections.queries';
import { useBookingStore } from '../booking.store';
import { reportPrefillOf } from '../inspection.utils';

const route = getRouteApi('/_site/inspection/');

export function useReportPrefill(isSignedIn: boolean) {
  const { report: reportId } = route.useSearch();
  const navigate = route.useNavigate();
  const startNewHome = useBookingStore((state) => state.startNewHome);
  const report = useQuery({
    ...inspectionQueries.reportHome(reportId ?? ''),
    enabled: isSignedIn && reportId !== undefined,
    retry: false,
  });
  const isSettled = report.isSuccess || report.isError;

  useEffect(() => {
    if (reportId === undefined || !isSettled) {
      return;
    }
    const prefill = report.data ? reportPrefillOf(report.data) : null;
    if (prefill) {
      startNewHome(prefill);
    }
    void navigate({ search: { step: 1 }, replace: true });
  }, [reportId, isSettled, report.data, startNewHome, navigate]);
}
