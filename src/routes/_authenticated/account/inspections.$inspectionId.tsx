import { createFileRoute, notFound } from '@tanstack/react-router';
import { PendingPage } from '@/components/layout/pending-page';
import {
  InspectionReportPage,
  inspectionReportQueries,
  InspectionReportUnavailable,
} from '@/features/inspection-report';
import { i18n, loadFeatureNamespaces } from '@/i18n/i18n';
import { pageTitle } from '@/i18n/page-title';
import { isAppError } from '@/lib/errors';

export const Route = createFileRoute('/_authenticated/account/inspections/$inspectionId')({
  beforeLoad: () => loadFeatureNamespaces(['inspectionReport', 'inspections']),
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.query({
        ...inspectionReportQueries.detail(params.inspectionId),
        staleTime: 'static',
      });
    } catch (error) {
      if (isAppError(error) && error.code === 'not_found') throw notFound();
      throw error;
    }
  },
  head: () => ({ meta: [{ title: pageTitle(i18n.t('inspectionReport:pageTitle')) }] }),
  pendingComponent: PendingPage,
  notFoundComponent: InspectionReportUnavailable,
  component: InspectionReportRoute,
});

function InspectionReportRoute() {
  const { inspectionId } = Route.useParams();
  return <InspectionReportPage inspectionId={inspectionId} />;
}
