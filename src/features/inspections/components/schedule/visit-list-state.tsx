import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

type VisitListStateProps = {
  query: Pick<UseQueryResult, 'isPending' | 'isFetching' | 'refetch'>;
  errorTitle: string;
  emptyTitle: string;
  emptyText: string;
  hasData: boolean;
};

export function VisitListState({
  query,
  errorTitle,
  emptyTitle,
  emptyText,
  hasData,
}: VisitListStateProps) {
  const { t } = useTranslation('common');

  if (query.isPending) {
    return <Skeleton className="h-60 rounded-lg" />;
  }
  if (!hasData) {
    return (
      <EmptyState
        kind="error"
        title={errorTitle}
        action={
          <Button
            type="button"
            variant="outline"
            size="md"
            className="touch-target"
            loading={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {t('actions.retry')}
          </Button>
        }
      />
    );
  }
  return <EmptyState title={emptyTitle} description={emptyText} />;
}
