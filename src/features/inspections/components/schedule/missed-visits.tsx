import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { inspectionQueries, useIsResolvingMissed } from '../../api/inspections.queries';
import { useBookingText } from '../../hooks/use-booking-text';
import { useScheduleSearch } from '../../hooks/use-schedule-search';
import type { MissedInspection } from '../../inspection.types';
import { AppointmentSheet } from '../appointment-sheet';
import { InspectionHistory } from '../inspection-history';
import { MissedVisitForm } from './missed-visit-form';
import { VisitContact } from './visit-contact';
import { VisitListState } from './visit-list-state';

export function MissedVisits() {
  const { t } = useTranslation('inspections');
  const { search, update, openSheet } = useScheduleSearch();
  const isResolving = useIsResolvingMissed();
  const missed = useQuery(inspectionQueries.missed());
  const [opened, setOpened] = useState<MissedInspection | null>(null);
  const visits = missed.data ?? [];
  const selected =
    visits.find((visit) => visit.id === search.sheet) ??
    (opened?.id === search.sheet ? opened : undefined);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-muted-foreground">{t('schedule.missed.description')}</p>
      {visits.length === 0 ? (
        <VisitListState
          query={missed}
          hasData={missed.data !== undefined}
          errorTitle={t('schedule.missed.error')}
          emptyTitle={t('schedule.missed.empty.title')}
          emptyText={t('schedule.missed.empty.text')}
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {visits.map((visit) => (
            <li key={visit.id}>
              <MissedVisitRow
                visit={visit}
                onOpen={() => {
                  setOpened(visit);
                  openSheet(visit.id);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {selected ? (
        <AppointmentSheet
          title={t('appointments.drawer.title', {
            date: formatDate(selected.starts_at, { day: 'numeric', month: 'short' }),
          })}
          description={t('schedule.missed.sheetDescription')}
          onClose={() => {
            if (!isResolving) {
              update({ sheet: undefined });
            }
          }}
          className="data-[side=right]:sm:w-full data-[side=right]:sm:max-w-160"
        >
          <MissedVisitFacts visit={selected} />
          <MissedVisitForm
            key={selected.id}
            visit={selected}
            onDone={() => {
              update({ sheet: undefined });
            }}
          />
          <InspectionHistory inspectionId={selected.id} asAdmin />
        </AppointmentSheet>
      ) : null}
    </div>
  );
}

type MissedVisitProps = {
  visit: MissedInspection;
};

function MissedVisitFacts({ visit, isRow = false }: MissedVisitProps & { isRow?: boolean }) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();

  return (
    <div className="flex min-w-0 flex-col gap-0.5 text-small">
      <strong className="text-body-sm leading-snug wrap-anywhere">
        {text.addressLine(visit.address_text, visit.city_name)}
      </strong>
      <span className="text-muted-foreground tabular-nums first-letter:uppercase">
        {text.date(visit.starts_at)}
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

function MissedVisitRow({ visit, onOpen }: MissedVisitProps & { onOpen: () => void }) {
  const { t } = useTranslation('inspections');

  return (
    <article className="flex items-center justify-between gap-3 rounded-lg border border-card bg-card px-3.5 py-2.5 shadow-card-soft">
      <MissedVisitFacts visit={visit} isRow />
      <Button
        type="button"
        variant="outline"
        size="md"
        className="touch-target shrink-0"
        aria-label={t('schedule.missed.resolveLabel', { number: visit.number })}
        onClick={onOpen}
      >
        {t('schedule.missed.resolve')}
      </Button>
    </article>
  );
}
