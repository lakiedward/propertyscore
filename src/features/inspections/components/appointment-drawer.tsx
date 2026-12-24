import { CalendarClockIcon, CalendarXIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { StageTimeline, type Stage } from '@/components/feedback/stage-timeline';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useErrorMessage } from '@/i18n/error-message';
import { formatBucharestDate } from '@/i18n/format';
import { isAppError } from '@/lib/errors';
import { useCancelMyInspection, useMoveMyInspection } from '../api/my-inspection.queries';
import { useAppointmentNotice } from '../hooks/use-appointment-notice';
import { useBookingText } from '../hooks/use-booking-text';
import type { AppointmentMode, MyInspection } from '../inspection.types';
import type { AppointmentOptions } from '../inspection.utils';
import { AppointmentSheet } from './appointment-sheet';
import { ClientReschedule, RescheduleClosed } from './client-reschedule';
import { InspectionHistory } from './inspection-history';
import { InspectionStatusPill } from './inspection-status-pill';

type AppointmentDrawerProps = {
  userId: string;
  appointment: MyInspection;
  options: AppointmentOptions;
  mode: AppointmentMode | undefined;
  onModeChange: (mode: AppointmentMode) => void;
  onClose: () => void;
};

export function AppointmentDrawer({
  userId,
  appointment,
  options,
  mode,
  onModeChange,
  onClose,
}: AppointmentDrawerProps) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();
  const noticeText = useAppointmentNotice();
  const errorMessage = useErrorMessage();
  const move = useMoveMyInspection(userId, appointment.id);
  const cancel = useCancelMyInspection(userId, appointment.id);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [isUnknown, setIsUnknown] = useState(false);
  const isTaken = isAppError(move.error) && move.error.reason === 'slot_taken';

  const send = (isCheck: boolean) => {
    if (!startsAt || move.isAlreadySending()) {
      return;
    }
    move.mutate(
      {
        startsAt,
        previousStartsAt: move.variables?.previousStartsAt ?? appointment.starts_at,
        isCheck,
      },
      {
        onSuccess: (result) => {
          setIsUnknown(result === 'unknown');
          if (result === 'moved') {
            toast.success(t('appointments.reschedule.done'));
            onModeChange('details');
          }
        },
        onError: (error) => {
          setIsUnknown(false);
          if (isAppError(error) && error.reason === 'slot_taken') {
            setStartsAt(null);
          }
        },
      },
    );
  };

  const leaveReschedule = () => {
    setStartsAt(null);
    setIsUnknown(false);
    move.reset();
    onModeChange('details');
  };

  const changedText =
    move.data === 'changed'
      ? appointment.status === 'cancelled'
        ? t('appointments.reschedule.cancelledElsewhere')
        : t('appointments.reschedule.movedElsewhere', { date: text.date(appointment.starts_at) })
      : null;
  const closedText =
    changedText ??
    noticeText(options.notice) ??
    (options.canReschedule ? null : noticeText('locked'));
  const isPickerShown =
    move.isPending ||
    move.data === 'moved' ||
    isUnknown ||
    (options.canReschedule && changedText === null);
  const moveError = isUnknown
    ? t('appointments.reschedule.unknown')
    : move.data === 'notMoved'
      ? t('appointments.reschedule.notMoved')
      : move.error && !isTaken
        ? errorMessage(move.error)
        : null;

  return (
    <AppointmentSheet
      title={t('appointments.drawer.title', {
        date: formatBucharestDate(appointment.starts_at, { day: 'numeric', month: 'short' }),
      })}
      description={t('appointments.drawer.description')}
      onClose={onClose}
      isBusy={move.isPending || cancel.isPending}
      className="data-[side=right]:sm:max-w-110"
    >
      {mode === 'reschedule' && isPickerShown ? (
        <ClientReschedule
          appointment={appointment}
          startsAt={startsAt}
          isTaken={isTaken}
          isPending={move.isPending}
          isUnknown={isUnknown}
          alert={
            moveError === null || move.isPending ? null : (
              <Alert tone={isUnknown ? 'warning' : 'error'}>
                <AlertDescription className="text-foreground">{moveError}</AlertDescription>
              </Alert>
            )
          }
          onPick={(value) => {
            setStartsAt(value);
            move.reset();
          }}
          onConfirm={() => {
            send(false);
          }}
          onCheck={() => {
            send(true);
          }}
          onBack={leaveReschedule}
        />
      ) : mode === 'reschedule' && closedText !== null ? (
        <RescheduleClosed text={closedText} onBack={leaveReschedule} />
      ) : (
        <Details
          appointment={appointment}
          options={options}
          cancel={cancel}
          onReschedule={() => {
            onModeChange('reschedule');
          }}
          onCancelled={onClose}
        />
      )}
    </AppointmentSheet>
  );
}

type DetailRowKey = 'date' | 'address' | 'inspector' | 'opener' | 'phone' | 'notes';

type DetailsProps = {
  appointment: MyInspection;
  options: AppointmentOptions;
  cancel: ReturnType<typeof useCancelMyInspection>;
  onReschedule: () => void;
  onCancelled: () => void;
};

function Details({ appointment, options, cancel, onReschedule, onCancelled }: DetailsProps) {
  const { t } = useTranslation('inspections');
  const { t: tCommon } = useTranslation('common');
  const text = useBookingText();
  const noticeText = useAppointmentNotice();
  const errorMessage = useErrorMessage();
  const notice = noticeText(options.notice);
  const isCancelUnknown = cancel.data === 'unknown';
  const cancelError = isCancelUnknown
    ? t('appointments.cancel.unknown')
    : cancel.data === 'notCancelled'
      ? t('appointments.cancel.notCancelled')
      : cancel.error
        ? errorMessage(cancel.error)
        : null;
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const dateText = text.date(appointment.starts_at);
  const notes = text.accessNotes(appointment.access_tags, appointment.access_notes);
  const allRows: { key: DetailRowKey; value: string }[] = [
    { key: 'date', value: dateText },
    { key: 'address', value: text.addressLine(appointment.address_text, appointment.city_name) },
    {
      key: 'inspector',
      value: appointment.inspector_name ?? t('appointments.inspectorPending'),
    },
    { key: 'opener', value: appointment.access_name ?? '' },
    { key: 'phone', value: appointment.access_phone ?? '' },
    { key: 'notes', value: notes },
  ];
  const rows = allRows.filter((row) => row.value !== '');
  const isCancelled = appointment.status === 'cancelled';
  const isAssigned = appointment.inspector_name !== null;
  const isDone = appointment.status === 'completed' || appointment.status === 'book_ready';
  const stages: Stage[] = [
    {
      id: 'booked',
      label: t('appointments.stages.booked'),
      meta: formatBucharestDate(appointment.created_at),
      state: 'done',
    },
    isCancelled
      ? {
          id: 'cancelled',
          label: t('appointments.stages.cancelled'),
          meta: appointment.cancelled_at
            ? formatBucharestDate(appointment.cancelled_at)
            : undefined,
          state: 'cancelled',
        }
      : {
          id: 'assigned',
          label: t('appointments.stages.assigned'),
          meta: appointment.inspector_name ?? t('appointments.stages.inProgress'),
          state: isAssigned || isDone ? 'done' : 'current',
        },
    {
      id: 'visit',
      label: t('appointments.stages.visit'),
      meta: dateText,
      state: isCancelled ? 'cancelled' : isDone ? 'done' : isAssigned ? 'current' : 'upcoming',
    },
    {
      id: 'review',
      label: t('appointments.stages.review'),
      meta: t('appointments.stages.reviewMeta'),
      state:
        appointment.status === 'book_ready'
          ? 'done'
          : appointment.status === 'completed'
            ? 'current'
            : 'upcoming',
    },
    {
      id: 'book',
      label: t('appointments.stages.book'),
      meta: t('booking.confirmation.stages.bookMeta'),
      state: appointment.status === 'book_ready' ? 'done' : 'upcoming',
    },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <span className="font-mono text-small text-muted-foreground">
          {t('appointments.number', { number: appointment.number })}
        </span>
        <InspectionStatusPill status={appointment.status} audience="client" />
      </div>
      <dl className="flex flex-col">
        {rows.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 border-b border-border-subtle py-2.5 text-body-sm"
          >
            <dt className="text-muted-foreground">{t(`appointments.rows.${row.key}`)}</dt>
            <dd className="font-semibold first-letter:uppercase">{row.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2.5">
        <strong className="text-h4">{t('appointments.stages.title')}</strong>
        <StageTimeline
          label={t('appointments.stages.label')}
          stages={stages}
          orientation="vertical"
        />
      </div>
      <InspectionHistory inspectionId={appointment.id} />
      {options.canReschedule && appointment.reschedule_until ? (
        <p className="border-t border-border-subtle pt-4 text-small text-muted-foreground">
          {t('appointments.reschedule.limit', {
            day: formatBucharestDate(appointment.reschedule_until, { weekday: 'long' }),
            date: formatBucharestDate(appointment.reschedule_until, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }),
            time: formatBucharestDate(appointment.reschedule_until, {
              hour: '2-digit',
              minute: '2-digit',
            }),
          })}
        </p>
      ) : notice ? (
        <p className="border-t border-border-subtle pt-4 text-small text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {options.canCancel ? (
        <div className="flex flex-wrap gap-2.5">
          {options.canReschedule ? (
            <Button type="button" variant="secondary" onClick={onReschedule}>
              <CalendarClockIcon aria-hidden />
              {t('appointments.reschedule.open')}
            </Button>
          ) : null}
          <ConfirmDialog
            isOpen={isCancelOpen}
            onOpenChange={(isOpen) => {
              setIsCancelOpen(isOpen);
              cancel.reset();
            }}
            tone={isCancelUnknown ? 'default' : 'destructive'}
            title={t('appointments.cancel.title', { date: dateText })}
            description={t('appointments.cancel.text')}
            confirmLabel={t(
              isCancelUnknown ? 'appointments.checkAgain' : 'appointments.cancel.confirm',
            )}
            pendingLabel={t(
              cancel.variables?.isCheck ? 'appointments.checking' : 'appointments.cancel.pending',
            )}
            cancelLabel={isCancelUnknown ? tCommon('actions.close') : t('appointments.cancel.keep')}
            {...(isCancelUnknown ? {} : { confirmIcon: CalendarXIcon })}
            isPending={cancel.isPending}
            onConfirm={() => {
              if (cancel.isAlreadySending()) {
                return;
              }
              cancel.mutate(
                { isCheck: isCancelUnknown },
                {
                  onSuccess: (result) => {
                    if (result === 'cancelled') {
                      toast.success(t('appointments.cancel.done'));
                      setIsCancelOpen(false);
                      onCancelled();
                    }
                  },
                },
              );
            }}
            trigger={
              <Button type="button" variant="destructive">
                <CalendarXIcon aria-hidden />
                {t('appointments.cancel.open')}
              </Button>
            }
          >
            {cancelError === null || cancel.isPending ? null : (
              <Alert tone={isCancelUnknown ? 'warning' : 'error'}>
                <AlertDescription className="text-foreground">{cancelError}</AlertDescription>
              </Alert>
            )}
          </ConfirmDialog>
        </div>
      ) : null}
    </>
  );
}
