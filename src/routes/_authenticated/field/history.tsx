import { createFileRoute } from '@tanstack/react-router';
import { panelPageHead } from '@/components/layout/panel-page-head';
import { PendingPage } from '@/components/layout/pending-page';
import { fieldInspectionQueries, InspectorHistoryPage } from '@/features/field-inspection';
import { loadFeatureNamespaces } from '@/i18n/i18n';

export const Route = createFileRoute('/_authenticated/field/history')({
  beforeLoad: () => loadFeatureNamespaces(['fieldInspection']),
  loader: ({ context }) =>
    context.queryClient.infiniteQuery({
      ...fieldInspectionQueries.history(),
      staleTime: 'static',
    }),
  head: panelPageHead('panel.field.nav.history'),
  pendingComponent: PendingPage,
  component: InspectorHistoryPage,
});
