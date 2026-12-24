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
import {
  inspectionQueries,
  useCancelInspectionAsAdmin,
  useInvalidateBookingChanges,
} from '../../api/inspections.queries';
import { getVisitState } from '../../api/missed-visits.api';
import { cancelReasonSchema, type CancelReasonValues } from '../../booking.schemas';
import type { AdminInspection, StartedWork } from '../../inspection.types';
import { isSaveUncertain, isVisitChanged } from '../../inspection.utils';
import { VisitReasonField } from '../visit-reason-field';

type CancelVisitDialogProps = {
  inspection: AdminInspection;
  onCancelled: () => void;
};

export function CancelVisitDialog({ inspection, onCancelled }: CancelVisitDialogProps) {
  const { t } = useTranslation('inspections');
  const errorMessage = useErrorMessage();
  const formId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [startedMeanwhile, setStartedMeanwhile] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const cancel = useCancelInspectionAsAdmin();
  const invalidate = useInvalidateBookingChanges();
  const isStarted = inspection.status === 'in_progress' || startedMeanwhile;
  const work = useQuery({
    ...inspectionQueries.startedWork(inspection.id),
    enabled: isOpen && isStarted,
  });
  const form = useForm<CancelReasonValues>({
    resolver: zodResolver(cancelReasonSchema),
    defaultValues: { reason: '' },
  });

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      form.reset();
      cancel.reset();
      setCheckFailed(false);
    }
    setIsOpen(open);
  };

  const closeAsChanged = () => {
    toast.error(t('schedule.visitChanged'));
    setIsOpen(false);
    void invalidate();
    onCancelled();
  };

  const handleSubmit = form.handleSubmit(async ({ reason }) => {
    if (isChecking || cancel.isPending) {
      return;
    }
    setCheckFailed(false);
    cancel.reset();
    setIsChecking(true);
    const status = await getVisitState(inspection.id).then(
      (visit) => visit.status,
      () => null,
    );
    setIsChecking(false);
    if (status === null) {
      setCheckFailed(true);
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
    cancel.mutate(
      { inspectionId: inspection.id, reason },
      {
        onSuccess: () => {
          toast.success(t('appointments.cancel.done'));
          setIsOpen(false);
          onCancelled();
        },
        onError: (error) => {
          if (isVisitChanged(error)) {
            closeAsChanged();
          }
        },
      },
    );
  });

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      tone="destructive"
      title={t('schedule.cancel.title', { number: inspection.number })}
      description={isStarted ? t('schedule.cancel.startedText') : t('schedule.cancel.text')}
      confirmLabel={t('appointments.cancel.confirm')}
      pendingLabel={t('appointments.cancel.pending')}
      cancelLabel={t('schedule.cancel.back')}
      confirmIcon={CalendarXIcon}
      isPending={isChecking || cancel.isPending}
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
        <Controller
          name="reason"
          control={form.control}
          render={({ field, fieldState }) => (
            <VisitReasonField
              label={t('schedule.cancel.reason')}
              field={field}
              fieldState={fieldState}
            />
          )}
        />
        {checkFailed || (cancel.isError && !isVisitChanged(cancel.error)) ? (
          <Alert tone="error">
            <AlertDescription>
              {checkFailed
                ? t('schedule.cancel.checkFailed')
                : isSaveUncertain(cancel.error)
                  ? t('schedule.saveUncertain')
                  : errorMessage(cancel.error)}
            </AlertDescription>
          </Alert>
        ) : null}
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
