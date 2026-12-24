import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatBucharestDate } from '@/i18n/format';
import { bucharestDay } from '@/lib/bucharest-time';
import { cn } from '@/lib/utils';
import { inspectionQueries } from '../../api/inspections.queries';
import { useBookingText } from '../../hooks/use-booking-text';
import { useCancelCodeLabel } from '../../hooks/use-cancel-code-label';
import type { CancelledInspection } from '../../inspection.types';
import { lateCancellationDay, lateCancellations } from '../../late-cancellations.utils';
import { VisitContact } from './visit-contact';

const PHONE_ROWS = 3;

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

export function LateCancellations() {
  const { t } = useTranslation('inspections');
  const { t: tCommon } = useTranslation('common');
  const titleId = useId();
  const listId = useId();
  const [isExpanded, setIsExpanded] = useState(false);
  const recent = useQuery(inspectionQueries.recentlyCancelled());
  const now = new Date(Math.max(recent.dataUpdatedAt, recent.errorUpdatedAt));
  const visits = lateCancellations(recent.data ?? [], now);

  if (visits.length === 0 && !recent.isError) {
    return null;
  }

  return (
    <section
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-warning-border bg-warning-surface p-2.5 md:p-3.5"
    >
      <h2 id={titleId} className="flex flex-wrap items-center gap-2 text-body font-extrabold">
        {t('schedule.late.title')}
        {visits.length > 0 ? (
          <Badge variant="destructive" className="tabular-nums">
            {visits.length}
          </Badge>
        ) : null}
      </h2>
      {recent.isError ? (
        <Alert tone="error">
          <AlertDescription className="flex flex-col items-start gap-2 text-foreground">
            {t(visits.length > 0 ? 'schedule.late.staleError' : 'schedule.late.error')}
            <Button
              type="button"
              variant="outline"
              size="md"
              className="touch-target"
              loading={recent.isFetching}
              onClick={() => void recent.refetch()}
            >
              {tCommon('actions.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {visits.length > 0 ? (
        <ul id={listId} aria-labelledby={titleId} className="flex flex-col gap-2">
          {visits.map((visit, index) => (
            <li
              key={visit.id}
              className={cn(!isExpanded && index >= PHONE_ROWS && 'max-md:hidden')}
            >
              <LateCancellationRow visit={visit} now={now} />
            </li>
          ))}
        </ul>
      ) : null}
      {visits.length > PHONE_ROWS ? (
        <Button
          type="button"
          variant="ghost"
          size="md"
          className="touch-target self-start md:hidden"
          aria-expanded={isExpanded}
          aria-controls={listId}
          onClick={() => {
            setIsExpanded(!isExpanded);
          }}
        >
          {isExpanded
            ? t('schedule.late.showLess')
            : t('schedule.late.showAll', { count: visits.length })}
        </Button>
      ) : null}
    </section>
  );
}

type LateCancellationRowProps = {
  visit: CancelledInspection;
  now: Date;
};

function LateCancellationRow({ visit, now }: LateCancellationRowProps) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();
  const codeLabel = useCancelCodeLabel();
  const cancelledAt =
    bucharestDay(new Date(visit.cancelled_at)) === bucharestDay(now)
      ? t('schedule.late.today', { time: formatBucharestDate(visit.cancelled_at, TIME) })
      : formatBucharestDate(visit.cancelled_at, { day: 'numeric', month: 'short', ...TIME });

  return (
    <article className="flex min-w-0 flex-col gap-0.5 rounded-lg border border-card bg-card px-2.5 py-2 text-small tabular-nums md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-x-4 md:px-3.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <strong className="text-body-sm leading-snug wrap-anywhere">
          {t(`schedule.late.${lateCancellationDay(visit.starts_at, now)}`, {
            time: formatBucharestDate(visit.starts_at, TIME),
          })}
          {' · '}
          {text.addressLine(visit.address_text, visit.city_name)}
        </strong>
        <span className="wrap-anywhere text-muted-foreground">
          {[codeLabel(visit.cancel_code), visit.cancelled_by_name, cancelledAt]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <VisitContact
        name={
          visit.inspector_phone
            ? t('appointments.inspector', { name: visit.inspector_name })
            : t('schedule.late.noPhone', { name: visit.inspector_name })
        }
        phone={visit.inspector_phone}
      />
    </article>
  );
}
