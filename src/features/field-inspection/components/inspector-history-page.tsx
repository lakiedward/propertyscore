import { useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/feedback/status-pill';
import { EmptyState } from '@/components/layout/empty-state';
import { LoadMoreButton } from '@/components/layout/load-more-button';
import { formatDate } from '@/i18n/format';
import { fieldInspectionQueries } from '../api/field-inspection.queries';
import type { HistoryItem } from '../field-inspection.types';

const DAY = { day: 'numeric', month: 'short', year: 'numeric' } as const;

const REVIEW_TONES = {
  not_submitted: 'neutral',
  submitted: 'info',
  changes_requested: 'warning',
  approved: 'success',
} as const satisfies Record<HistoryItem['review_status'], string>;

export function InspectorHistoryPage() {
  const { t } = useTranslation('fieldInspection');
  const history = useSuspenseInfiniteQuery(fieldInspectionQueries.history());
  const items = history.data.pages.flatMap((page) => page.items);

  if (items.length === 0) {
    return <EmptyState title={t('history.emptyTitle')} description={t('history.emptyText')} />;
  }

  return (
    <div className="flex flex-col gap-3">
      <ul
        aria-label={t('history.label')}
        className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-card bg-card shadow-card-soft"
      >
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to="/field/inspections/$inspectionId"
              params={{ inspectionId: item.id }}
              search={{}}
              className="flex items-center gap-2 px-3.5 py-2.5 outline-none hover:bg-background focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset md:px-4.5"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <strong className="text-small font-bold">
                    {t('history.title', { number: item.number, city: item.city_name })}
                  </strong>
                  <StatusPill
                    shape="tag"
                    tone={REVIEW_TONES[item.review_status]}
                    label={t(`history.status.${item.review_status}`)}
                  />
                </span>
                <span className="text-small text-muted-foreground tabular-nums">
                  {t('history.dates', {
                    visit: formatDate(item.starts_at, DAY),
                    sent: formatDate(item.submitted_at, DAY),
                  })}
                </span>
              </span>
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
      {history.hasNextPage ? (
        <LoadMoreButton
          label={t('history.more')}
          isLoading={history.isFetchingNextPage}
          onLoadMore={() => void history.fetchNextPage()}
          className="self-center"
        />
      ) : null}
    </div>
  );
}
