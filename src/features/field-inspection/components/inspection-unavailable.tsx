import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { Button } from '@/components/ui/button';
import { fieldInspectionQueries } from '../api/field-inspection.queries';
import { goneReason } from '../gone-text';

const route = getRouteApi('/_authenticated/field/inspections/$inspectionId');

export function InspectionUnavailable() {
  const { t } = useTranslation('fieldInspection');
  const { t: tCommon } = useTranslation('common');
  const router = useRouter();
  const { inspectionId } = route.useParams();
  const [isRetrying, setIsRetrying] = useState(false);
  const outcome = useQuery({
    ...fieldInspectionQueries.outcome(inspectionId),
    enabled: false,
  });
  const reason = goneReason(outcome.data);
  const isTaken = outcome.data === 'no_longer_assigned';
  const canRetry = outcome.isError || outcome.data === 'assigned';

  const retry = async () => {
    setIsRetrying(true);
    const { data } = await outcome.refetch();
    if (data === 'assigned') {
      await router.invalidate();
    }
    setIsRetrying(false);
  };

  return (
    <EmptyState
      title={reason ? t(`gone.reason.${reason}`) : t(isTaken ? 'gone.title' : 'unavailable.title')}
      description={
        reason === 'administrator' || reason === 'refused'
          ? t(`gone.detail.${reason}`)
          : reason || isTaken
            ? undefined
            : t('unavailable.text')
      }
      action={
        <div className="flex flex-wrap justify-center gap-2.5">
          {canRetry ? (
            <Button
              type="button"
              variant="outline"
              loading={isRetrying}
              onClick={() => {
                void retry();
              }}
            >
              {tCommon('actions.retry')}
            </Button>
          ) : null}
          <Button asChild>
            <Link to="/field" search={{ day: 'today' }}>
              {t('submitted.back')}
            </Link>
          </Button>
        </div>
      }
    />
  );
}
