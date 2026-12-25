import { useQuery } from '@tanstack/react-query';
import { InfoIcon, TriangleAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/i18n/format';
import { inspectionReviewQueries } from '../api/inspection-review.queries';

const COUNT_LIMIT = 1000;

const DATE_FORMAT = { dateStyle: 'long', timeZone: 'Europe/Bucharest' } as const;

export function CleanupNotice() {
  const { t } = useTranslation(['inspectionReview', 'common']);
  const { data, isError, isFetching, errorUpdateCount, refetch } = useQuery(
    inspectionReviewQueries.cleanupStatus(),
  );
  const hasFailed = isError || (data === undefined && errorUpdateCount > 0);

  return (
    <>
      {data?.is_paused ? (
        <Alert tone="info">
          <InfoIcon aria-hidden />
          <AlertTitle>{t('cleanup.paused.title')}</AlertTitle>
          <AlertDescription className="text-pretty">
            {t('cleanup.paused.description', { date: formatDate(data.switched_at, DATE_FORMAT) })}
          </AlertDescription>
        </Alert>
      ) : data && data.overdue_count > 0 ? (
        <Alert tone="warning">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>{t('cleanup.overdue.title')}</AlertTitle>
          <AlertDescription className="text-pretty">
            {data.overdue_count >= COUNT_LIMIT
              ? t('cleanup.overdue.limit')
              : t('cleanup.overdue.files', { count: data.overdue_count })}
          </AlertDescription>
        </Alert>
      ) : null}
      {hasFailed ? (
        <Alert role="status" className="md:items-center">
          <InfoIcon aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {t('cleanup.failed')}
            <Button
              variant="outline"
              size="sm"
              loading={isFetching}
              onClick={() => void refetch()}
              className="touch-target"
            >
              {t('common:actions.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}
