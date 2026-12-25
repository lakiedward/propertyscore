import { createFileRoute } from '@tanstack/react-router';
import { panelPageHead } from '@/components/layout/panel-page-head';
import { PendingPage } from '@/components/layout/pending-page';
import {
  InspectionReviewsPage,
  inspectionReviewQueries,
  reviewListSearchSchema,
} from '@/features/inspection-review';
import { loadFeatureNamespaces } from '@/i18n/i18n';

export const Route = createFileRoute('/_authenticated/admin/inspections/')({
  validateSearch: reviewListSearchSchema,
  loaderDeps: ({ search }) => ({ tab: search.tab }),
  beforeLoad: () => loadFeatureNamespaces(['inspectionReview']),
  loader: ({ context, deps }) => {
    void context.queryClient.query(inspectionReviewQueries.cleanupStatus()).catch(() => undefined);
    return Promise.all([
      context.queryClient.query({ ...inspectionReviewQueries.counts(), staleTime: 'static' }),
      context.queryClient.infiniteQuery({
        ...inspectionReviewQueries.list(deps.tab),
        staleTime: 'static',
      }),
    ]);
  },
  head: panelPageHead('panel.admin.nav.inspections'),
  pendingComponent: PendingPage,
  component: InspectionReviewsPage,
});
