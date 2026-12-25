import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { CalendarXIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useErrorMessage } from '@/i18n/error-message';
import { AppError } from '@/lib/errors';
import {
  inspectionQueries,
  useCancelInspectionAsAdmin,
  useInvalidateBookingChanges,
} from '../../api/inspections.queries';
import { getVisitState } from '../../api/missed-visits.api';
import { isVisitMarked } from '../../api/visit-decisions.api';
import { useSaveDecision, type DecisionResult } from '../../api/visit-decisions.queries';
import {
  cancelReasonSchema,
  optionalReasonSchema,
  type CancelReasonValues,
} from '../../booking.schemas';
import type { AdminInspection, StartedWork } from '../../inspection.types';
import { isSaveUncertain, isVisitChanged } from '../../inspection.utils';
import { VisitReasonField } from '../visit-reason-field';
import { RadioRows } from './radio-rows';
import { SettleProblemAlert } from './settle-problem';

const CANCELLERS = ['client', 'us'] as const;

type Canceller = (typeof CANCELLERS)[number];

type CancelVisitDialogProps = {
  inspection: Pick<AdminInspection, 'id' | 'number' | 'status'>;
  isReasonOptional?: boolean;
  onHoldChange?: (isHeld: boolean) => void;
  onCancelled?: () => void;
};

export function CancelVisitDialog({
  inspection,
  isReasonOptional = false,
  onHoldChange,
  onCancelled,
}: CancelVisitDialogProps) {
  const { t } = useTranslation('inspections');
  const errorMessage = useErrorMessage();
  const formId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [startedMeanwhile, setStartedMeanwhile] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [canceller, setCanceller] = useState<Canceller | null>(null);
  const [isCancellerMissing, setIsCancellerMissing] = useState(false);
  const [decisionProblem, setDecisionProblem] = useState<Exclude<
    DecisionResult,
    { kind: 'saved' | 'decided' | 'changed' }
  > | null>(null);
  const cancel = useCancelInspectionAsAdmin();
  const decide = useSaveDecision();
  const invalidate = useInvalidateBookingChanges();
  const isStarted = inspection.status === 'in_progress' || startedMeanwhile;
  const isAwaiting = inspection.status === 'awaiting_reschedule';
  const asksCanceller = !isStarted && !isAwaiting;
  const isUnknown = decisionProblem?.kind === 'unknown';
  const isOurs = asksCanceller && canceller === 'us';
  const work = useQuery({
    ...inspectionQueries.startedWork(inspection.id),
    enabled: isOpen && isStarted,
  });
  const form = useForm<CancelReasonValues>({
    resolver: zodResolver(isReasonOptional || isOurs ? optionalReasonSchema : cancelReasonSchema),
    defaultValues: { reason: '' },
  });

  const handleOpenChange = (open: boolean) => {
    if (!open && !isUnknown) {
      form.reset();
      cancel.reset();
      setCheckFailed(false);
      setCanceller(null);
      setIsCancellerMissing(false);
      setDecisionProblem(null);
    }
    setIsOpen(open);
    onHoldChange?.(open || isUnknown);
  };

  const close = () => {
    setIsOpen(false);
    onHoldChange?.(false);
  };

  const closeAsChanged = () => {
    toast.error(t('schedule.visitChanged'));
    close();
    void invalidate();
    onCancelled?.();
  };

  const decideForUs = async (reason: string) => {
    const result = await decide.mutateAsync({
      inspectionId: inspection.id,
      accessReportedAt: null,
      corrected: null,
      choice: { outcome: 'we_cannot_come', reason, lateCallAt: null, lateAgreedStart: null },
      known: null,
      before: decisionProblem?.kind === 'unknown' ? decisionProblem.before : null,
    });
    if (result.kind === 'saved') {
      toast.success(t('schedule.cancel.oursDone'));
      close();
      onCancelled?.();
    } else if (result.kind === 'changed' || result.kind === 'decided') {
      closeAsChanged();
    } else {
      setDecisionProblem(result);
    }
  };

  const handleSubmit = form.handleSubmit(
    async ({ reason }) => {
      if (isChecking || cancel.isPending || decide.isPending) {
        return;
      }
      if (isUnknown) {
        await decideForUs(reason);
        return;
      }
      if (asksCanceller && canceller === null) {
        setIsCancellerMissing(true);
        return;
      }
      setCheckFailed(false);
      setDecisionProblem(null);
      cancel.reset();
      setIsChecking(true);
      const checked = await Promise.all([
        getVisitState(inspection.id),
        asksCanceller ? isVisitMarked(inspection.id) : false,
      ]).catch(() => null);
      setIsChecking(false);
      if (checked === null) {
        setCheckFailed(true);
        return;
      }
      const [{ status }, isMarked] = checked;
      if (isAwaiting !== (status === 'awaiting_reschedule')) {
        closeAsChanged();
        return;
      }
      if (status === 'in_progress' && !isStarted) {
        setStartedMeanwhile(true);
        return;
      }
      if (status === 'cancelled' || status === 'completed' || status === 'book_ready') {
        closeAsChanged();
        return;
      }
      if (isMarked) {
        toast.error(
          errorMessage(new AppError('validation', 'visit_marked', { reason: 'visit_marked' })),
        );
        close();
        void invalidate();
        return;
      }
      if (isOurs) {
        await decideForUs(reason);
        return;
      }
      try {
        await cancel.mutateAsync({ inspectionId: inspection.id, reason });
      } catch (error) {
        if (isVisitChanged(error)) {
          closeAsChanged();
        }
        return;
      }
      toast.success(t('appointments.cancel.done'));
      close();
      onCancelled?.();
    },
    () => {
      setIsCancellerMissing(asksCanceller && canceller === null);
    },
  );

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      tone="destructive"
      title={t('schedule.cancel.title', { number: inspection.number })}
      description={
        isStarted
          ? t('schedule.cancel.startedText')
          : isOurs
            ? t('schedule.cancel.oursText')
            : t('schedule.cancel.text')
      }
      confirmLabel={t(
        isUnknown
          ? 'schedule.settle.checkAgain'
          : isOurs
            ? 'schedule.cancel.oursConfirm'
            : 'appointments.cancel.confirm',
      )}
      footerNote={
        decisionProblem !== null ? (
          <SettleProblemAlert problem={decisionProblem} />
        ) : checkFailed || (cancel.isError && !isVisitChanged(cancel.error)) ? (
          <Alert tone="error">
            <AlertDescription>
              {checkFailed
                ? t('schedule.cancel.checkFailed')
                : isSaveUncertain(cancel.error)
                  ? t('schedule.saveUncertain')
                  : errorMessage(cancel.error)}
            </AlertDescription>
          </Alert>
        ) : isCancellerMissing ? (
          <Alert tone="error">
            <AlertDescription>{t('schedule.cancel.whoMissing')}</AlertDescription>
          </Alert>
        ) : null
      }
      pendingLabel={t('appointments.cancel.pending')}
      cancelLabel={t('schedule.cancel.back')}
      confirmIcon={CalendarXIcon}
      isPending={isChecking || cancel.isPending || decide.isPending}
      formId={formId}
      trigger={
        <Button
          type="button"
          variant="outlineDestructive"
          size="md"
          className="touch-target max-sm:h-control"
        >
          <CalendarXIcon aria-hidden />
          {t('schedule.drawer.cancel')}
        </Button>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
        className="flex flex-col gap-3"
      >
        {isStarted ? (
          <StartedWorkNotice
            work={work.data}
            isError={work.isError}
            startedMeanwhile={startedMeanwhile}
          />
        ) : null}
        {asksCanceller ? (
          <RadioRows
            legend={t('schedule.cancel.who')}
            options={CANCELLERS.map((value) => ({
              value,
              label: t(`schedule.cancel.by.${value}`),
            }))}
            value={canceller}
            isDisabled={isUnknown}
            error={isCancellerMissing ? t('schedule.decision.missing') : null}
            onChange={(value) => {
              setCanceller(value);
              setIsCancellerMissing(false);
              setDecisionProblem(null);
              form.clearErrors();
            }}
          />
        ) : null}
        <Controller
          name="reason"
          control={form.control}
          render={({ field, fieldState }) => (
            <VisitReasonField
              label={t(
                isOurs
                  ? 'schedule.decision.reason'
                  : isReasonOptional
                    ? 'schedule.cancel.reasonOptional'
                    : 'schedule.cancel.reason',
              )}
              field={field}
              fieldState={fieldState}
              isReadOnly={isUnknown}
              hint={t('schedule.healthHint')}
            />
          )}
        />
      </form>
    </ConfirmDialog>
  );
}

type StartedWorkNoticeProps = {
  work: StartedWork | undefined;
  isError: boolean;
  startedMeanwhile: boolean;
};

function StartedWorkNotice({ work, isError, startedMeanwhile }: StartedWorkNoticeProps) {
  const { t } = useTranslation('inspections');

  return (
    <Alert tone="warning">
      <AlertDescription>
        {startedMeanwhile ? <p>{t('schedule.cancel.startedMeanwhile')}</p> : null}
        <p>
          {work?.answers === 0 && work.files === 0
            ? t('schedule.cancel.nothingLost')
            : work
              ? t('schedule.cancel.lostWork', {
                  answers: t('schedule.cancel.answers', { count: work.answers }),
                  files: t('schedule.cancel.files', { count: work.files }),
                })
              : isError
                ? t('schedule.cancel.lostWorkUnknown')
                : t('schedule.cancel.lostWorkLoading')}
        </p>
      </AlertDescription>
    </Alert>
  );
}
