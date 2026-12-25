import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronDownIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LoadMoreButton } from '@/components/layout/load-more-button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatDateTime } from '@/i18n/format';
import { inspectionQueries } from '../../api/inspections.queries';
import { useBookingText } from '../../hooks/use-booking-text';
import { useCancelCodeLabel } from '../../hooks/use-cancel-code-label';
import type { CancelledInspection } from '../../inspection.types';
import { VisitContact } from './visit-contact';
import { VisitDecisions } from './visit-decisions';
import { VisitListState } from './visit-list-state';

export function CancelledVisits() {
  const { t } = useTranslation('inspections');
  const cancelled = useInfiniteQuery(inspectionQueries.cancelled());
  const visits = Array.from(
    new Map(
      (cancelled.data?.pages ?? []).flatMap((page) => page.items).map((visit) => [visit.id, visit]),
    ).values(),
  );

  if (visits.length === 0) {
    return (
      <VisitListState
        query={cancelled}
        hasData={cancelled.data !== undefined}
        errorTitle={t('schedule.cancelled.error')}
        emptyTitle={t('schedule.cancelled.empty.title')}
        emptyText={t('schedule.cancelled.empty.text')}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={t('schedule.tabs.cancelled')} className="flex flex-col gap-2">
        {visits.map((visit) => (
          <li key={visit.id}>
            <CancelledVisitRow visit={visit} />
          </li>
        ))}
      </ul>
      {cancelled.isFetchNextPageError ? (
        <Alert tone="error">
          <AlertDescription>{t('schedule.cancelled.moreError')}</AlertDescription>
        </Alert>
      ) : null}
      {cancelled.hasNextPage ? (
        <LoadMoreButton
          label={t('schedule.cancelled.more')}
          isLoading={cancelled.isFetchingNextPage}
          onLoadMore={() => void cancelled.fetchNextPage()}
          className="self-center"
        />
      ) : null}
    </div>
  );
}

type CancelledVisitRowProps = {
  visit: CancelledInspection;
};

function CancelledVisitRow({ visit }: CancelledVisitRowProps) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();
  const codeLabel = useCancelCodeLabel();

  return (
    <Collapsible asChild>
      <article className="group flex min-w-0 flex-col rounded-lg border border-card bg-card px-3.5 py-2.5 text-small shadow-card-soft">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-x-2">
              <Badge variant="secondary">{codeLabel(visit.cancel_code)}</Badge>
              <span className="text-caption text-muted-foreground tabular-nums">
                {t('appointments.number', { number: visit.number })}
              </span>
            </span>
            <strong className="text-body-sm leading-snug wrap-anywhere">
              {text.addressLine(visit.address_text, visit.city_name)}
            </strong>
            {visit.cancel_reason ? (
              <p className="wrap-anywhere whitespace-pre-line group-data-[state=closed]:line-clamp-1">
                {t('schedule.cancelled.reason', { reason: visit.cancel_reason })}
              </p>
            ) : null}
            <VisitContact name={visit.client_name} phone={visit.client_phone} />
            {visit.inspector_name && visit.inspector_phone ? (
              <VisitContact
                name={t('appointments.inspector', { name: visit.inspector_name })}
                phone={visit.inspector_phone}
              />
            ) : null}
          </div>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="touch-target -mr-1.5 shrink-0"
              aria-label={t('schedule.cancelled.details', { number: visit.number })}
            >
              <ChevronDownIcon aria-hidden className="group-data-[state=open]:rotate-180" />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="flex flex-col gap-0.5 pt-0.5 text-muted-foreground tabular-nums">
          <span>{t('schedule.cancelled.visit', { date: text.date(visit.starts_at) })}</span>
          {visit.inspector_phone ? null : (
            <span>
              {visit.inspector_name
                ? t('appointments.inspector', { name: visit.inspector_name })
                : t('schedule.phone.noInspector')}
            </span>
          )}
          <span>
            {visit.cancelled_by_name
              ? t('schedule.cancelled.by', {
                  date: formatDateTime(visit.cancelled_at),
                  name: visit.cancelled_by_name,
                })
              : t('appointments.cancelledOn', { date: formatDateTime(visit.cancelled_at) })}
          </span>
          <div className="pt-2 text-foreground empty:hidden">
            <VisitDecisions
              inspectionId={visit.id}
              client={{ name: visit.client_name, phone: visit.client_phone }}
              isHiddenWhenEmpty
            />
          </div>
        </CollapsibleContent>
      </article>
    </Collapsible>
  );
}
