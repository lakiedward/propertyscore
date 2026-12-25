import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatBucharestDate } from '@/i18n/format';
import { useBookingText } from '../../hooks/use-booking-text';
import type { AwaitingInspection } from '../../inspection.types';
import { awaitingState } from '../../visit-decisions.utils';

const DAY = { day: 'numeric', month: 'short' } as const;

type AwaitingVisitRowProps = {
  visit: AwaitingInspection;
  onOpen: () => void;
};

export function AwaitingVisitRow({ visit, onOpen }: AwaitingVisitRowProps) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();
  const state = awaitingState(visit);

  return (
    <article className="flex items-center justify-between gap-3 rounded-lg border border-card bg-card px-3.5 py-2.5 shadow-card-soft">
      <div className="flex min-w-0 flex-col items-start gap-0.5 text-small tabular-nums">
        <Badge variant={state === 'running' ? 'secondary' : 'destructive'}>
          {state === 'running' && visit.choose_by
            ? t('schedule.awaiting.until', { date: formatBucharestDate(visit.choose_by, DAY) })
            : t(`schedule.awaiting.state.${state === 'overdue' ? 'overdue' : 'toInform'}`)}
        </Badge>
        <strong className="text-body-sm leading-snug wrap-anywhere">
          {text.addressLine(visit.address_text, visit.city_name)}
        </strong>
        <span className="wrap-anywhere text-muted-foreground">
          {[
            visit.client_name,
            t('schedule.awaiting.was', { date: formatBucharestDate(visit.starts_at, DAY) }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="md"
        className="touch-target shrink-0"
        aria-label={t('schedule.awaiting.openLabel', { number: visit.number })}
        onClick={onOpen}
      >
        {t('schedule.awaiting.open')}
      </Button>
    </article>
  );
}
