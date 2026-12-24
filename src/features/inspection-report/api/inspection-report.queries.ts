import { queryOptions } from '@tanstack/react-query';
import { getInspectionReport } from './inspection-report.api';

export const inspectionReportQueries = {
  all: () => ['inspection-report'] as const,
  detail: (inspectionId: string) =>
    queryOptions({
      queryKey: [...inspectionReportQueries.all(), 'detail', inspectionId],
      queryFn: () => getInspectionReport(inspectionId),
    }),
};
