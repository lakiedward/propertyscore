import { getRouteApi } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PanelPageHeader } from '@/components/layout/panel-page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { oneOf } from '@/lib/utils';
import { SMART_CHECK_ADMIN_TABS } from '../smart-check-admin.types';
import { AdminAccessTab } from './admin-access-tab';
import { AdminReportsTab } from './admin-reports-tab';

const [REPORTS_TAB, ACCESS_TAB] = SMART_CHECK_ADMIN_TABS;

const route = getRouteApi('/_authenticated/admin/smart-check');

export function SmartCheckAdminPage() {
  const { t } = useTranslation('staff');
  const search = route.useSearch();
  const navigate = route.useNavigate();

  return (
    <Tabs
      value={search.tab}
      onValueChange={(value) => {
        const tab = oneOf(SMART_CHECK_ADMIN_TABS, value);
        if (tab) {
          void navigate({ search: (previous) => ({ ...previous, tab }) });
        }
      }}
      className="gap-5"
    >
      <PanelPageHeader
        description={t('smartCheck.description')}
        actions={
          <TabsList variant="pill" aria-label={t('smartCheck.tabs.label')}>
            {SMART_CHECK_ADMIN_TABS.map((tab) => (
              <TabsTrigger key={tab} value={tab}>
                {t(`smartCheck.tabs.${tab}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        }
      />
      <TabsContent value={REPORTS_TAB} className="text-base">
        <AdminReportsTab />
      </TabsContent>
      <TabsContent value={ACCESS_TAB} className="text-base">
        <AdminAccessTab />
      </TabsContent>
    </Tabs>
  );
}
