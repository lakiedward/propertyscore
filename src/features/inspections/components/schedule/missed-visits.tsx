import { useQuery } from '@tanstack/react-query';
import { ChevronDownIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useNow } from '@/hooks/use-now';
import { formatBucharestDate } from '@/i18n/format';
import { preferredScrollBehavior } from '@/lib/scroll';
import { cn } from '@/lib/utils';
import { inspectionQueries } from '../../api/inspections.queries';
import { useIsSettlingVisit } from '../../api/visit-decisions.queries';
import { useBookingText } from '../../hooks/use-booking-text';
import { useScheduleSearch } from '../../hooks/use-schedule-search';
import type { AwaitingInspection, MissedInspection } from '../../inspection.types';
import { visitEnd } from '../../slots.utils';
import {
  awaitingState,
  orderAwaiting,
  orderMissed,
  visitTimeText,
} from '../../visit-decisions.utils';
import { AppointmentSheet } from '../appointment-sheet';
import { InspectionHistory } from '../inspection-history';
import { AwaitingVisitRow } from './awaiting-visits';
import { DismissMarkDialog } from './dismiss-mark-dialog';
import { VisitContact } from './visit-contact';
import { VisitDecisionForm } from './visit-decision-form';
import { VisitDecisions } from './visit-decisions';
import { VisitListState } from './visit-list-state';
import { VisitMarkFacts } from './visit-mark-facts';

const CLOCK_TICK_MS = 30_000;

type OpenedVisit =
  | { kind: 'missed'; visit: MissedInspection }
  | { kind: 'decided'; visit: ListedVisit; isMoved?: boolean };

type ListedVisit = Pick<
  MissedInspection,
  'id' | 'number' | 'starts_at' | 'address_text' | 'city_name' | 'client_name' | 'client_phone'
> & { inspector_name: string | null; former_inspector_name?: string | null };

export function MissedVisits() {
  const { t } = useTranslation('inspections');
  const awaitingTitleId = useId();
  const awaitingRef = useRef<HTMLHeadingElement>(null);
  const { search, update, openSheet } = useScheduleSearch();
  const isSettling = useIsSettlingVisit();
  const missed = useQuery(inspectionQueries.missed());
  const awaiting = useQuery(inspectionQueries.awaiting());
  const [opened, setOpened] = useState<OpenedVisit | null>(null);
  const visits = orderMissed(missed.data ?? []);
  const waiting = orderAwaiting(awaiting.data ?? []);
  const toInform = waiting.filter((visit) => awaitingState(visit) === 'toInform').length;
  const overdue = waiting.filter((visit) => awaitingState(visit) === 'overdue').length;
  const shownAwaiting = waiting.find((visit) => visit.id === search.sheet);
  const shownMissed = visits.find((visit) => visit.id === search.sheet);
  const kept = opened?.visit.id === search.sheet ? opened : null;
  const selected: OpenedVisit | null =
    kept?.kind === 'missed'
      ? { kind: 'missed', visit: shownMissed ?? kept.visit }
      : kept?.isMoved
        ? kept
        : shownAwaiting
          ? { kind: 'decided', visit: shownAwaiting }
          : (kept ?? (shownMissed ? { kind: 'missed', visit: shownMissed } : null));
  if (selected && opened?.visit !== selected.visit) {
    setOpened(selected);
  }
  const isEmpty = visits.length === 0 && waiting.length === 0;
  const areBothRead = missed.data !== undefined && awaiting.data !== undefined;

  const close = () => {
    update({ sheet: undefined });
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-muted-foreground">{t('schedule.missed.description')}</p>
      {toInform + overdue > 0 ? (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 justify-between whitespace-normal tabular-nums"
          onClick={() => {
            awaitingRef.current?.focus({ preventScroll: true });
            awaitingRef.current?.scrollIntoView({ behavior: preferredScrollBehavior() });
          }}
        >
          {[
            toInform > 0 ? t('schedule.awaiting.countToInform', { total: toInform }) : null,
            overdue > 0 ? t('schedule.awaiting.countOverdue', { total: overdue }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          <ChevronDownIcon aria-hidden />
        </Button>
      ) : null}
      {missed.isError && missed.data ? <StaleNotice /> : null}
      {visits.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {visits.map((visit) => (
            <li key={visit.id}>
              <MissedVisitRow
                visit={visit}
                onOpen={() => {
                  setOpened({ kind: 'missed', visit });
                  openSheet(visit.id);
                }}
              />
            </li>
          ))}
        </ul>
      ) : missed.data === undefined || (isEmpty && areBothRead) ? (
        <VisitListState
          query={missed}
          hasData={missed.data !== undefined}
          errorTitle={t('schedule.missed.error')}
          emptyTitle={t('schedule.missed.empty.title')}
          emptyText={t('schedule.missed.empty.text')}
        />
      ) : null}
      {waiting.length > 0 || awaiting.isError ? (
        <section aria-labelledby={awaitingTitleId} className="mt-2 flex flex-col gap-2">
          <h2
            id={awaitingTitleId}
            ref={awaitingRef}
            tabIndex={-1}
            className="scroll-mt-20 rounded-sm text-body font-extrabold outline-none focus-visible:ring-3 focus-visible:ring-ring"
          >
            {t('schedule.awaiting.title')}
          </h2>
          {awaiting.data === undefined ? (
            <VisitListState
              query={awaiting}
              hasData={false}
              errorTitle={t('schedule.awaiting.error')}
              emptyTitle=""
              emptyText=""
            />
          ) : (
            <>
              {awaiting.isError ? <StaleNotice /> : null}
              <AwaitingList
                visits={waiting}
                onOpen={(visit) => {
                  setOpened({ kind: 'decided', visit });
                  openSheet(visit.id);
                }}
              />
            </>
          )}
        </section>
      ) : null}
      {selected ? (
        <AppointmentSheet
          title={t('appointments.drawer.title', {
            date: formatBucharestDate(selected.visit.starts_at, { day: 'numeric', month: 'short' }),
          })}
          description={t('schedule.missed.sheetDescription')}
          onClose={() => {
            if (!isSettling) {
              close();
            }
          }}
          className="data-[side=right]:sm:w-full data-[side=right]:sm:max-w-160"
        >
          <VisitFacts visit={selected.visit} />
          {selected.kind === 'decided' && selected.isMoved ? (
            <Alert tone="success">
              <AlertDescription>{t('schedule.awaiting.movedUnassigned')}</AlertDescription>
            </Alert>
          ) : null}
          {selected.kind === 'decided' ? (
            <VisitDecisions
              inspectionId={selected.visit.id}
              client={{ name: selected.visit.client_name, phone: selected.visit.client_phone }}
              onLeft={close}
              onMoved={(startsAt) => {
                setOpened({
                  kind: 'decided',
                  visit: {
                    ...selected.visit,
                    starts_at: startsAt,
                    inspector_name: null,
                    former_inspector_name: null,
                  },
                  isMoved: true,
                });
              }}
            />
          ) : (
            <MissedVisitDecision
              key={selected.visit.id}
              visit={selected.visit}
              isGone={missed.data !== undefined && !shownMissed}
              onDecided={() => {
                setOpened({ kind: 'decided', visit: selected.visit });
              }}
              onClose={close}
            />
          )}
          <InspectionHistory inspectionId={selected.visit.id} asAdmin />
        </AppointmentSheet>
      ) : null}
    </div>
  );
}

function StaleNotice() {
  const { t } = useTranslation('inspections');
  return (
    <Alert tone="error">
      <AlertDescription>{t('schedule.late.staleError')}</AlertDescription>
    </Alert>
  );
}

type AwaitingListProps = {
  visits: readonly AwaitingInspection[];
  onOpen: (visit: AwaitingInspection) => void;
};

function AwaitingList({ visits, onOpen }: AwaitingListProps) {
  return (
    <ul className="flex flex-col gap-2">
      {visits.map((visit) => (
        <li key={visit.id}>
          <AwaitingVisitRow
            visit={visit}
            onOpen={() => {
              onOpen(visit);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

type MissedVisitDecisionProps = {
  visit: MissedInspection;
  isGone: boolean;
  onDecided: () => void;
  onClose: () => void;
};

function MissedVisitDecision({ visit, isGone, onDecided, onClose }: MissedVisitDecisionProps) {
  const { t } = useTranslation('inspections');
  const isSettling = useIsSettlingVisit();
  const isOver = isGone && !isSettling;
  const isMarked = visit.access_reported_at !== null;
  const isEnded = new Date(visit.ends_at) <= useNow(CLOCK_TICK_MS);

  return (
    <>
      {isOver ? null : <VisitMarkFacts mark={visit} />}
      {isMarked && !isOver ? (
        <DismissMarkDialog
          visit={visit}
          isEnded={isEnded}
          isDisabled={isSettling}
          onDone={() => {
            if (!isEnded) {
              onClose();
            }
          }}
        />
      ) : null}
      <VisitDecisionForm
        inspectionId={visit.id}
        isGone={isGone}
        subject={{
          startsAt: visit.starts_at,
          mark: visit,
          previousNoAccessAt: visit.previous_no_access_at,
        }}
        onSaved={() => {
          toast.success(t('schedule.decision.saved'));
          onDecided();
        }}
        onDecidedElsewhere={() => {
          toast.error(t('schedule.decision.decidedElsewhere'));
          onDecided();
        }}
        onChanged={() => {
          toast.error(t('schedule.settle.changed'));
          onClose();
        }}
        onBack={onClose}
      />
      {isOver ? (
        <VisitDecisions
          inspectionId={visit.id}
          client={{ name: visit.client_name, phone: visit.client_phone }}
          isHiddenWhenEmpty
          onLeft={onClose}
        />
      ) : null}
    </>
  );
}

function VisitFacts({ visit, isRow = false }: { visit: ListedVisit; isRow?: boolean }) {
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

function MissedVisitRow({ visit, onOpen }: { visit: MissedInspection; onOpen: () => void }) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();
  const isMarked = visit.access_reported_at !== null;

  return (
    <article
      className={cn(
        'flex items-center justify-between gap-3 rounded-lg border border-card bg-card px-3.5 py-2.5 shadow-card-soft',
        isMarked && 'border-warning-border bg-warning-surface',
      )}
    >
      {isMarked ? (
        <div className="flex min-w-0 flex-col items-start gap-0.5 text-small tabular-nums">
          <Badge variant="destructive">
            {visit.access_reason === null
              ? t('schedule.mark.badge')
              : t(`schedule.mark.reasons.${visit.access_reason}`)}
          </Badge>
          <strong className="text-body-sm leading-snug wrap-anywhere">
            {text.addressLine(visit.address_text, visit.city_name)}
          </strong>
          <span className="wrap-anywhere text-muted-foreground">
            {[
              formatBucharestDate(visit.starts_at, {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }),
              visit.reported_by_name,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      ) : (
        <VisitFacts visit={visit} isRow />
      )}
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
