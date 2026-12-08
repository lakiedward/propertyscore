import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { panelPageHead } from '@/components/layout/panel-page-head';
import {
  ADMIN_REPORT_FILTERS,
  SMART_CHECK_ADMIN_TABS,
  SmartCheckAdminPage,
  smartCheckAdminQueries,
} from '@/features/smart-check-admin';
import { loadFeatureNamespaces } from '@/i18n/i18n';

const smartCheckSearchSchema = z.object({
  tab: z.enum(SMART_CHECK_ADMIN_TABS).catch('reports').default('reports'),
  filter: z.enum(ADMIN_REPORT_FILTERS).catch('attention').default('attention'),
  q: z.string().max(100).catch('').default(''),
});

export const Route = createFileRoute('/_authenticated/admin/smart-check')({
  validateSearch: smartCheckSearchSchema,
  beforeLoad: () => loadFeatureNamespaces(['staff']),
  loader: ({ context, location }) => {
    const search = smartCheckSearchSchema.parse(location.search);
    void context.queryClient
      .infiniteQuery(smartCheckAdminQueries.reports({ status: search.filter, search: search.q }))
      .catch(() => undefined);
  },
  head: panelPageHead('panel.admin.nav.smartCheck'),
  component: SmartCheckAdminPage,
});
