import { createFileRoute, notFound } from '@tanstack/react-router';
import { panelPageHead } from '@/components/layout/panel-page-head';
import { PendingPage } from '@/components/layout/pending-page';
import {
  InspectionReviewPage,
  inspectionReviewQueries,
  reviewDetailSearchSchema,
} from '@/features/inspection-review';
import { loadFeatureNamespaces } from '@/i18n/i18n';
import { isAppError } from '@/lib/errors';

export const Route = createFileRoute('/_authenticated/admin/inspections/$inspectionId')({
  validateSearch: reviewDetailSearchSchema,
  beforeLoad: () => loadFeatureNamespaces(['inspectionReview', 'fieldInspection']),
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.query({
        ...inspectionReviewQueries.detail(params.inspectionId),
        staleTime: 'static',
      });
    } catch (error) {
      if (isAppError(error) && error.code === 'validation') {
        throw notFound();
      }
      throw error;
    }
  },
  head: panelPageHead('panel.admin.nav.inspections'),
  pendingComponent: PendingPage,
  component: InspectionReviewPage,
});
