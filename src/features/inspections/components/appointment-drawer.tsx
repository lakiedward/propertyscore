import { CalendarClockIcon, CalendarXIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { StageTimeline, type Stage } from '@/components/feedback/stage-timeline';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useErrorMessage } from '@/i18n/error-message';
import { formatBucharestDate } from '@/i18n/format';
import { isAppError } from '@/lib/errors';
import {
  moveResult,
  useCancelMyInspection,
  useMoveMyInspection,
  type RequestedMove,
  type UnconfirmedChange,
} from '../api/my-inspection.queries';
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
  unconfirmed: UnconfirmedChange | null;
  options: AppointmentOptions;
  mode: AppointmentMode | undefined;
  onModeChange: (mode: AppointmentMode) => void;
  onClose: () => void;
};

export function AppointmentDrawer({
  userId,
  appointment,
  unconfirmed,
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
  const isTaken = isAppError(move.error) && move.error.reason === 'slot_taken';

  const isChecking = move.isPending && move.variables.isCheck;
  const isUnknown = isChecking || (move.data === 'unknown' && unconfirmed !== null);
  const isReadLater = move.data === 'unknown' && unconfirmed === null;
  const outcome = isReadLater ? moveResult(appointment, move.variables) : move.data;

  const send = (requested: RequestedMove, isCheck: boolean) => {
    if (move.isAlreadySending()) {
      return;
    }
    move.mutate(
      { ...requested, isCheck },
      {
        onSuccess: (result) => {
          if (result === 'moved') {
            toast.success(t('appointments.reschedule.done'));
            onModeChange('details');
          }
        },
        onError: (error) => {
          if (isAppError(error) && error.reason === 'slot_taken') {
            setStartsAt(null);
          }
        },
      },
    );
  };

  const leaveReschedule = () => {
    setStartsAt(null);
    if (unconfirmed?.move) {
      send(unconfirmed.move, true);
    } else {
      move.reset();
    }
    onModeChange('details');
  };

  const changedText =
    outcome === 'changed'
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
    (options.canReschedule && changedText === null && unconfirmed === null && outcome !== 'moved');
  const unknownMoveText = unconfirmed?.move
    ? t('appointments.reschedule.unknown', { date: text.date(unconfirmed.move.startsAt) })
    : null;
  const moveError = isUnknown
    ? unknownMoveText
    : outcome === 'notMoved'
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
      isBusy={(move.isPending && !isChecking) || (cancel.isPending && !cancel.variables.isCheck)}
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
            if (startsAt) {
              send(
                {
                  startsAt,
                  previousStartsAt: move.variables?.previousStartsAt ?? appointment.starts_at,
                },
                false,
              );
            }
          }}
          onCheck={() => {
            if (unconfirmed?.move) {
              send(unconfirmed.move, true);
            }
          }}
          onBack={leaveReschedule}
        />
      ) : mode === 'reschedule' && unconfirmed === null && outcome === 'moved' ? (
        <RescheduleClosed
          tone="success"
          text={t('appointments.reschedule.done')}
          onBack={leaveReschedule}
        />
      ) : mode === 'reschedule' && unconfirmed === null && closedText !== null ? (
        <RescheduleClosed tone="warning" text={closedText} onBack={leaveReschedule} />
      ) : (
        <Details
          appointment={appointment}
          options={options}
          unconfirmed={unconfirmed}
          unknownMoveText={unknownMoveText}
          moveNote={
            isReadLater && outcome === 'moved' ? (
              <Alert tone="success">
                <AlertDescription className="text-foreground">
                  {t('appointments.reschedule.done')}
                </AlertDescription>
              </Alert>
            ) : outcome === 'notMoved' || changedText !== null ? (
              <Alert tone="warning">
                <AlertDescription className="text-foreground">
                  {changedText ?? t('appointments.reschedule.notMoved')}
                </AlertDescription>
              </Alert>
            ) : null
          }
          isCheckingMove={isChecking}
          onCheckMove={(requested) => {
            send(requested, true);
          }}
          cancel={cancel}
          onReschedule={() => {
            move.reset();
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
  unconfirmed: UnconfirmedChange | null;
  unknownMoveText: string | null;
  moveNote: ReactNode;
  isCheckingMove: boolean;
  onCheckMove: (requested: RequestedMove) => void;
  cancel: ReturnType<typeof useCancelMyInspection>;
  onReschedule: () => void;
  onCancelled: () => void;
};

function Details({
  appointment,
  options,
  unconfirmed,
  unknownMoveText,
  moveNote,
  isCheckingMove,
  onCheckMove,
  cancel,
  onReschedule,
  onCancelled,
}: DetailsProps) {
  const { t } = useTranslation('inspections');
  const { t: tCommon } = useTranslation('common');
  const text = useBookingText();
  const noticeText = useAppointmentNotice();
  const errorMessage = useErrorMessage();
  const notice = noticeText(options.notice);
  const isCheckingCancel = cancel.isPending && cancel.variables.isCheck;
  const isChecking = isCheckingMove || isCheckingCancel;
  const isCancelUnknown = isCheckingCancel || (cancel.data === 'unknown' && unconfirmed !== null);
  const isStillBooked =
    cancel.data === 'notCancelled' || (cancel.data === 'unknown' && unconfirmed === null);
  const cancelError = isCancelUnknown
    ? t('appointments.cancel.unknown')
    : isStillBooked
      ? t('appointments.cancel.notCancelled')
      : cancel.error
        ? errorMessage(cancel.error)
        : null;
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    topRef.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  const sendCancel = (isCheck: boolean) => {
    if (cancel.isAlreadySending()) {
      return;
    }
    cancel.mutate(
      { isCheck },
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
  };

  return (
    <>
      <div
        ref={topRef}
        className="flex scroll-mt-24 flex-wrap items-center justify-between gap-2.5"
      >
        <span className="font-mono text-small text-muted-foreground">
          {t('appointments.number', { number: appointment.number })}
        </span>
        <InspectionStatusPill status={appointment.status} audience="client" />
      </div>
      {unconfirmed ? (
        <Alert tone="warning">
          <AlertDescription className="flex flex-col items-start gap-2.5 text-foreground">
            {unconfirmed.isCancel ? t('appointments.cancel.unknown') : unknownMoveText}
            <Button
              type="button"
              variant="secondary"
              loading={isChecking}
              onClick={() => {
                if (unconfirmed.isCancel) {
                  sendCancel(true);
                } else if (unconfirmed.move) {
                  onCheckMove(unconfirmed.move);
                }
              }}
            >
              {t(isChecking ? 'appointments.checking' : 'appointments.checkAgain')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : isStillBooked && !isCancelOpen && !isCancelled ? (
        <Alert tone="warning">
          <AlertDescription className="text-foreground">
            {t('appointments.cancel.notCancelled')}
          </AlertDescription>
        </Alert>
      ) : (
        moveNote
      )}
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
      {unconfirmed ? null : options.canReschedule && appointment.reschedule_until ? (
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
          {options.canReschedule && unconfirmed === null ? (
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
            title={
              unconfirmed?.move
                ? t('appointments.cancel.titleUnsure')
                : t('appointments.cancel.title', { date: dateText })
            }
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
              sendCancel(isCancelUnknown);
            }}
            trigger={
              <Button type="button" variant="destructive" disabled={isChecking && !isCancelOpen}>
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
