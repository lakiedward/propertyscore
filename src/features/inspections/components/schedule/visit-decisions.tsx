import { useQuery } from '@tanstack/react-query';
import { CalendarClockIcon, PencilLineIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatBucharestDate } from '@/i18n/format';
import { inspectionQueries } from '../../api/inspections.queries';
import type { AwaitingInspection, VisitDecision } from '../../inspection.types';
import { OUTCOME_TEXT, visitTimeText } from '../../visit-decisions.utils';
import { RescheduleSection } from '../reschedule-section';
import { CancelVisitDialog } from './cancel-visit-dialog';
import { ClientCallDialog } from './client-call-dialog';
import { VisitContact } from './visit-contact';
import { VisitDecisionForm } from './visit-decision-form';
import { VisitMarkFacts } from './visit-mark-facts';

const MOMENT = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } as const;

type VisitDecisionsProps = {
  inspectionId: string;
  client: { name: string | null; phone: string | null };
  isHiddenWhenEmpty?: boolean;
  onLeft?: () => void;
  onMoved?: (startsAt: string) => void;
};

export function VisitDecisions({
  inspectionId,
  client,
  isHiddenWhenEmpty = false,
  onLeft,
  onMoved,
}: VisitDecisionsProps) {
  const { t } = useTranslation('inspections');
  const { t: tCommon } = useTranslation('common');
  const decisions = useQuery(inspectionQueries.decisions(inspectionId));
  const awaiting = useQuery(inspectionQueries.awaiting());
  const [view, setView] = useState<
    { kind: 'move'; visit: AwaitingInspection } | { kind: 'correct'; id: string } | null
  >(null);
  const [held, setHeld] = useState<AwaitingInspection | null>(null);
  const standing = awaiting.data?.find((visit) => visit.id === inspectionId) ?? held ?? undefined;
  const corrected =
    view?.kind === 'correct' ? decisions.data?.find(({ id }) => id === view.id) : undefined;
  const closeView = () => {
    setView(null);
  };

  if (view?.kind === 'move') {
    return (
      <RescheduleSection
        inspectionId={inspectionId}
        cityId={view.visit.city_id}
        cityName={view.visit.city_name}
        inspectorName={null}
        asAdmin
        isAwaitingClient
        onMoved={onMoved}
        onDone={closeView}
      />
    );
  }
  if (corrected) {
    return (
      <VisitDecisionForm
        inspectionId={inspectionId}
        subject={{ startsAt: corrected.visit_starts_at, mark: corrected, previousNoAccessAt: null }}
        corrected={corrected}
        isAwaiting={standing?.outcome_id === corrected.id}
        onSaved={(decision) => {
          toast.success(
            t(
              decision?.informed_at === null
                ? 'schedule.decision.correctedCall'
                : 'schedule.decision.corrected',
            ),
          );
          closeView();
        }}
        onDecidedElsewhere={() => {
          toast.error(t('schedule.settle.changed'));
          closeView();
        }}
        onChanged={() => {
          toast.error(t('schedule.settle.changed'));
          closeView();
        }}
        onBack={closeView}
      />
    );
  }
  if (decisions.isPending) {
    return isHiddenWhenEmpty ? null : <Skeleton className="h-40 rounded-lg" />;
  }
  if (decisions.data === undefined) {
    return (
      <Alert tone="error">
        <AlertDescription className="flex flex-col items-start gap-2 text-foreground">
          {t('schedule.decision.readError')}
          <Button
            type="button"
            variant="outline"
            size="md"
            className="touch-target"
            loading={decisions.isFetching}
            onClick={() => void decisions.refetch()}
          >
            {tCommon('actions.retry')}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (decisions.data.length === 0) {
    return null;
  }

  return (
    <section aria-label={t('schedule.decision.listLabel')} className="flex flex-col gap-3">
      {decisions.data.map((decision) => (
        <DecisionCard
          key={decision.id}
          inspectionId={inspectionId}
          decision={decision}
          standing={standing?.outcome_id === decision.id ? standing : undefined}
          client={client}
          onCorrect={() => {
            setView({ kind: 'correct', id: decision.id });
          }}
        />
      ))}
      {standing ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            size="md"
            className="touch-target max-sm:h-control"
            onClick={() => {
              setView({ kind: 'move', visit: standing });
            }}
          >
            <CalendarClockIcon aria-hidden />
            {t('schedule.awaiting.move')}
          </Button>
          <CancelVisitDialog
            inspection={{
              id: inspectionId,
              number: standing.number,
              status: 'awaiting_reschedule',
            }}
            isReasonOptional={standing.is_overdue}
            onHoldChange={(isHeld) => {
              setHeld(isHeld ? standing : null);
            }}
            onCancelled={onLeft}
          />
        </div>
      ) : null}
    </section>
  );
}

type DecisionCardProps = {
  inspectionId: string;
  decision: VisitDecision;
  standing: AwaitingInspection | undefined;
  client: { name: string | null; phone: string | null };
  onCorrect: () => void;
};

function DecisionCard({ inspectionId, decision, standing, client, onCorrect }: DecisionCardProps) {
  const { t } = useTranslation('inspections');
  const isUninformed = decision.informed_at === null;
  const decidedAt = formatBucharestDate(decision.decided_at, MOMENT);

  return (
    <article className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-card bg-card p-3.5 text-small shadow-card-soft">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <strong className="text-body-sm">
            {t(`schedule.decision.outcome.${OUTCOME_TEXT[decision.outcome]}`)}
          </strong>
          <Badge variant={decision.is_counted ? 'destructive' : 'secondary'}>
            {t(decision.is_counted ? 'schedule.decision.counted' : 'schedule.decision.notCounted')}
          </Badge>
        </span>
        <span className="text-muted-foreground tabular-nums">
          {t('schedule.decision.visitWas', {
            date: formatBucharestDate(decision.visit_starts_at, MOMENT),
          })}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {decision.decided_by_name
            ? t('schedule.decision.decidedBy', { date: decidedAt, name: decision.decided_by_name })
            : t('schedule.decision.decidedOn', { date: decidedAt })}
        </span>
        {decision.inspector_name ? (
          <span className="text-muted-foreground">
            {t('appointments.inspector', { name: decision.inspector_name })}
          </span>
        ) : null}
        {decision.reason ? (
          <p className="wrap-anywhere whitespace-pre-line">
            {t('schedule.cancelled.reason', { reason: decision.reason })}
          </p>
        ) : null}
        {decision.late_call_at && decision.late_agreed_start ? (
          <p className="tabular-nums">
            {t('schedule.decision.late.summary', {
              call: visitTimeText(decision.late_call_at),
              start: visitTimeText(decision.late_agreed_start),
            })}
          </p>
        ) : null}
      </div>
      <VisitMarkFacts mark={decision} />
      <ClientNews decision={decision} standing={standing} />
      {isUninformed ? <VisitContact name={client.name} phone={client.phone} /> : null}
      <div className="flex flex-wrap gap-2">
        {isUninformed ? (
          <ClientCallDialog
            inspectionId={inspectionId}
            decisionId={decision.id}
            isAwaiting={standing !== undefined}
            isCounted={decision.is_counted}
          />
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="md"
          className="touch-target max-sm:h-control"
          onClick={onCorrect}
        >
          <PencilLineIcon aria-hidden />
          {t('schedule.decision.correct')}
        </Button>
      </div>
    </article>
  );
}

function ClientNews({ decision, standing }: Pick<DecisionCardProps, 'decision' | 'standing'>) {
  const { t } = useTranslation('inspections');
  if (decision.informed_at === null) {
    return <p className="font-bold text-warning">{t('schedule.awaiting.callClient')}</p>;
  }
  const date = formatBucharestDate(decision.informed_at, MOMENT);
  return (
    <p className="tabular-nums">
      {t(
        standing === undefined
          ? 'schedule.awaiting.informed'
          : standing.is_informed_by_phone
            ? 'schedule.awaiting.informedByPhone'
            : 'schedule.awaiting.openedNotice',
        { date },
      )}
    </p>
  );
}
