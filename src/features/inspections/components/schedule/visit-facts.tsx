import { useTranslation } from 'react-i18next';
import { formatBucharestDate } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { useBookingText } from '../../hooks/use-booking-text';
import type { MissedInspection } from '../../inspection.types';
import { visitEnd } from '../../slots.utils';
import { visitTimeText } from '../../visit-decisions.utils';
import { VisitContact } from './visit-contact';

export type ListedVisit = Pick<
  MissedInspection,
  'id' | 'starts_at' | 'address_text' | 'city_name' | 'client_name' | 'client_phone'
> & { inspector_name: string | null; former_inspector_name?: string | null };

export function VisitFacts({ visit, isRow = false }: { visit: ListedVisit; isRow?: boolean }) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();

  return (
    <div className="flex min-w-0 flex-col gap-0.5 text-small">
      <strong className="text-body-sm leading-snug wrap-anywhere">
        {text.addressLine(visit.address_text, visit.city_name)}
      </strong>
      <span className="text-muted-foreground tabular-nums first-letter:uppercase">
        {t('booking.review.dateValue', {
          day: formatBucharestDate(visit.starts_at, {
            weekday: 'long',
            day: 'numeric',
            month: 'short',
          }),
          from: visitTimeText(visit.starts_at),
          to: visitTimeText(visitEnd(visit.starts_at).toISOString()),
        })}
      </span>
      <span className="text-muted-foreground">
        {visit.inspector_name
          ? t('appointments.inspector', { name: visit.inspector_name })
          : visit.former_inspector_name
            ? t('schedule.missed.formerInspector', { name: visit.former_inspector_name })
            : t('schedule.phone.noInspector')}
      </span>
      <span className={cn(isRow && 'max-md:hidden')}>
        <VisitContact name={visit.client_name} phone={visit.client_phone} />
      </span>
    </div>
  );
}
