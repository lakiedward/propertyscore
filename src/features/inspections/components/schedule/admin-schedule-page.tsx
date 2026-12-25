import { useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { PanelPageHeader } from '@/components/layout/panel-page-header';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useActiveTabInView } from '@/hooks/use-active-tab-in-view';
import { preferredScrollBehavior } from '@/lib/scroll';
import { oneOf } from '@/lib/utils';
import { inspectionQueries } from '../../api/inspections.queries';
import { SCHEDULE_TABS, type ScheduleTab } from '../../inspection.types';
import { awaitingState } from '../../visit-decisions.utils';
import { AdminAvailability } from './admin-availability';
import { CancelledVisits } from './cancelled-visits';
import { LateCancellations } from './late-cancellations';
import { MissedVisits } from './missed-visits';
import { ScheduleCalendar } from './schedule-calendar';

const TAB_CONTENT = {
  calendar: ScheduleCalendar,
  missed: MissedVisits,
  cancelled: CancelledVisits,
  availability: AdminAvailability,
} as const satisfies Record<ScheduleTab, ComponentType>;

const route = getRouteApi('/_authenticated/admin/appointments');

export function AdminSchedulePage() {
  const { t } = useTranslation('inspections');
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const tabListRef = useActiveTabInView<HTMLDivElement>(search.tab, {
    activeSelector: '[data-state="active"]',
    behavior: preferredScrollBehavior(),
  });
  const missed = useQuery(inspectionQueries.missed());
  const awaiting = useQuery(inspectionQueries.awaiting());
  const toSettle =
    (missed.data?.length ?? 0) +
    (awaiting.data ?? []).filter((visit) => awaitingState(visit) !== 'running').length;

  return (
    <Tabs
      value={search.tab}
      onValueChange={(value) => {
        const tab = oneOf(SCHEDULE_TABS, value);
        if (tab) {
          void navigate({
            search: (previous) => ({ ...previous, tab, sheet: undefined, mode: undefined }),
          });
        }
      }}
      className="gap-5"
    >
      <PanelPageHeader
        description={t('schedule.description')}
        compactBelow="lg"
        actions={
          <TabsList
            ref={tabListRef}
            variant="pill"
            aria-label={t('schedule.tabs.label')}
            className="relative max-lg:w-full max-lg:scroll-fade-x"
          >
            {SCHEDULE_TABS.map((tab) => (
              <TabsTrigger
                key={tab}
                value={tab}
                className="max-lg:group-data-[variant=pill]/tabs-list:flex-1"
              >
                {t(`schedule.tabs.${tab}`)}
                {tab === 'missed' && toSettle > 0 ? (
                  <Badge variant="destructive" className="tabular-nums">
                    {toSettle}
                  </Badge>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        }
      />
      <LateCancellations />
      {SCHEDULE_TABS.map((tab) => {
        const Content = TAB_CONTENT[tab];
        return (
          <TabsContent key={tab} value={tab} className="text-base">
            <Content />
          </TabsContent>
        );
      })}
    </Tabs>
  );
}
