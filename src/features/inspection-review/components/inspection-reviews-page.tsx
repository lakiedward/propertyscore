import { useSuspenseInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { LoadMoreButton } from '@/components/layout/load-more-button';
import { PanelPageHeader } from '@/components/layout/panel-page-header';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { oneOf } from '@/lib/utils';
import { inspectionReviewQueries } from '../api/inspection-review.queries';
import { REVIEW_TABS } from '../inspection-review.types';
import { CleanupNotice } from './cleanup-notice';
import { ReviewRow } from './review-row';
import { ReviewTabs } from './review-tabs';

const route = getRouteApi('/_authenticated/admin/inspections/');

export function InspectionReviewsPage() {
  const { t } = useTranslation('inspectionReview');
  const { tab } = route.useSearch();
  const navigate = route.useNavigate();
  const { data: counts } = useSuspenseQuery(inspectionReviewQueries.counts());
  const list = useSuspenseInfiniteQuery(inspectionReviewQueries.list(tab));
  const items = list.data.pages.flatMap((page) => page.items);

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        const next = oneOf(REVIEW_TABS, value);
        if (next) {
          void navigate({ search: { tab: next } });
        }
      }}
      className="gap-4"
    >
      <CleanupNotice />
      <PanelPageHeader
        compactBelow="lg"
        description={t('list.description')}
        actions={<ReviewTabs counts={counts} />}
      />
      <TabsContent value={tab} className="text-base">
        {items.length === 0 ? (
          <EmptyState
            title={t(`list.empty.${tab}.title`)}
            description={t(`list.empty.${tab}.description`)}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <ul
              aria-label={t(`tabs.${tab}`)}
              className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-card bg-card shadow-card-soft"
            >
              {items.map((item) => (
                <li key={item.id}>
                  <ReviewRow item={item} tab={tab} />
                </li>
              ))}
            </ul>
            {list.hasNextPage ? (
              <LoadMoreButton
                label={t('list.more')}
                isLoading={list.isFetchingNextPage}
                onLoadMore={() => void list.fetchNextPage()}
                className="self-center"
              />
            ) : null}
          </div>
        )}
      </TabsContent>
    </Tabs>
  );
}
