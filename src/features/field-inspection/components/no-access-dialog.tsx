import { DoorClosedLockedIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import type { WorkspaceInspection } from '../field-inspection.types';
import {
  EXPECTED_CALLS,
  NO_ACCESS_NOTE_MAX,
  NO_ACCESS_REASONS,
  TOLD_BY,
  type NoAccessForm,
  type NoAccessReason,
  type ToldBy,
} from '../no-access.types';
import {
  callsSinceArrival,
  isFutureTime,
  isLateArrival,
  meansVisitNotHeld,
  minutesLeftToWait,
  needsWait,
  timeText,
  visitInstant,
} from '../no-access.utils';
import { TimeField } from './time-field';

const REASON_FIELD = 'fieldset:first-of-type input';

const TOLD_BY_FIELD = 'fieldset:nth-of-type(2) input';

const ARRIVAL_FIELD = 'input[type="time"]';

type Submission = {
  reason: NoAccessReason;
  toldBy: ToldBy | null;
  correctedArrival: string | null;
  note: string;
};

type NoAccessDialogProps = {
  inspection: WorkspaceInspection;
  now: Date;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  trigger: ReactNode;
  form: NoAccessForm;
  onFormChange: (form: NoAccessForm) => void;
  arrivedAt: string | null;
  calls: readonly string[];
  failure: string | null;
  isUnknown: boolean;
  isPending: boolean;
  onSubmit: (submission: Submission) => void;
};

export function NoAccessDialog({
  inspection,
  now,
  isOpen,
  onOpenChange,
  trigger,
  form,
  onFormChange,
  arrivedAt,
  calls,
  failure,
  isUnknown,
  isPending,
  onSubmit,
}: NoAccessDialogProps) {
  const { t } = useTranslation('fieldInspection');
  const { t: tCommon } = useTranslation('common');
  const formId = useId();
  const noteId = useId();
  const noteHintId = useId();
  const [showsErrors, setShowsErrors] = useState(false);
  const { reason, toldBy, note } = form;
  const recordedTime = arrivedAt === null ? '' : timeText(arrivedAt);
  const time = form.arrivalTime ?? recordedTime;
  const isCorrected = time !== recordedTime;
  const arrival = isCorrected
    ? visitInstant(inspection.starts_at, time)
    : arrivedAt === null
      ? null
      : new Date(arrivedAt);
  const isFuture = arrival !== null && isFutureTime(arrival, now);
  const arrivalError = isFuture
    ? t('noAccess.future')
    : showsErrors && arrival === null
      ? t('noAccess.arrivalMissing')
      : null;
  const isToldByMissing = reason === 'told_cancelled' && toldBy === null;
  const firstError = !showsErrors
    ? null
    : reason === null
      ? t('noAccess.reasonMissing')
      : isToldByMissing
        ? t('noAccess.toldByMissing')
        : arrivalError;
  const minutesLeft =
    needsWait(reason) && arrival !== null && !isFuture
      ? minutesLeftToWait(inspection.starts_at, arrival, now)
      : 0;
  const callsAtDoor = arrival === null ? 0 : callsSinceArrival(calls, arrival);
  const isLocked = isPending || isUnknown;
  const advice =
    reason === 'told_cancelled'
      ? toldBy === 'other'
        ? t('noAccess.advice.nobody_answers')
        : null
      : reason === 'wrong_address' || reason === 'wrong_phone' || reason === null
        ? null
        : t(`noAccess.advice.${reason}`);

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        setShowsErrors(false);
        onOpenChange(open);
      }}
      tone="destructive"
      title={t('noAccess.open')}
      description={t('noAccess.evidence')}
      confirmLabel={
        isUnknown
          ? tCommon('actions.retry')
          : t(meansVisitNotHeld(reason) ? 'noAccess.confirmNotHeld' : 'noAccess.confirm')
      }
      pendingLabel={t('noAccess.pending')}
      confirmIcon={DoorClosedLockedIcon}
      isPending={isPending}
      isConfirmDisabled={minutesLeft > 0}
      formId={formId}
      trigger={trigger}
      footerNote={
        firstError !== null || failure !== null ? (
          <Alert tone="error">
            <AlertDescription>{firstError ?? failure}</AlertDescription>
          </Alert>
        ) : minutesLeft > 0 ? (
          <p className="text-center text-small font-bold tabular-nums">
            {t('noAccess.wait', { minutes: minutesLeft })}
          </p>
        ) : null
      }
    >
      <form
        id={formId}
        noValidate
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setShowsErrors(true);
          if (reason === null || isToldByMissing || arrival === null || isFuture) {
            event.currentTarget
              .querySelector<HTMLInputElement>(
                reason === null ? REASON_FIELD : isToldByMissing ? TOLD_BY_FIELD : ARRIVAL_FIELD,
              )
              ?.focus();
            return;
          }
          onSubmit({
            reason,
            toldBy: reason === 'told_cancelled' ? toldBy : null,
            correctedArrival: isCorrected ? arrival.toISOString() : null,
            note: note.trim(),
          });
        }}
      >
        <FieldSet disabled={isLocked} className="min-w-0 gap-0">
          <FieldLegend variant="label">{t('noAccess.reasonLabel')}</FieldLegend>
          {NO_ACCESS_REASONS.map((option) => (
            <RadioRow
              key={option}
              name={`${formId}-reason`}
              label={t(`noAccess.reason.${option}`)}
              isChecked={reason === option}
              onSelect={() => {
                onFormChange({ ...form, reason: option });
              }}
            />
          ))}
          {showsErrors && reason === null ? (
            <FieldError>{t('noAccess.reasonMissing')}</FieldError>
          ) : null}
        </FieldSet>
        {reason === 'told_cancelled' ? (
          <FieldSet disabled={isLocked} className="min-w-0 gap-0">
            <FieldLegend variant="label">{t('noAccess.toldBy')}</FieldLegend>
            {TOLD_BY.map((option) => (
              <RadioRow
                key={option}
                name={`${formId}-told-by`}
                label={t(`noAccess.told.${option}`)}
                isChecked={toldBy === option}
                onSelect={() => {
                  onFormChange({ ...form, toldBy: option });
                }}
              />
            ))}
            {showsErrors && isToldByMissing ? (
              <FieldError>{t('noAccess.toldByMissing')}</FieldError>
            ) : null}
          </FieldSet>
        ) : null}
        {advice === null ? null : (
          <Alert tone="info">
            <AlertDescription className="text-foreground">{advice}</AlertDescription>
          </Alert>
        )}
        <TimeField
          label={t('noAccess.arrivalLabel')}
          value={time}
          error={arrivalError}
          isDisabled={isLocked}
          onChange={(value) => {
            onFormChange({ ...form, arrivalTime: value });
          }}
        />
        {arrival !== null && !isFuture && isLateArrival(inspection.starts_at, arrival) ? (
          <Alert tone="warning">
            <AlertDescription className="text-foreground">{t('noAccess.late')}</AlertDescription>
          </Alert>
        ) : null}
        {calls.length > 0 ? (
          <p className="text-small tabular-nums">
            {t('noAccess.calledAt', { times: calls.map(timeText).join(', ') })}
          </p>
        ) : null}
        {needsWait(reason) && arrival !== null && callsAtDoor < EXPECTED_CALLS ? (
          <Alert tone="warning">
            <AlertDescription className="text-foreground">
              {t('noAccess.fewCalls')}
            </AlertDescription>
          </Alert>
        ) : null}
        <Field>
          <FieldLabel htmlFor={noteId}>{t('refuse.note')}</FieldLabel>
          <Textarea
            id={noteId}
            value={note}
            maxLength={NO_ACCESS_NOTE_MAX}
            readOnly={isLocked}
            aria-describedby={noteHintId}
            onChange={(event) => {
              onFormChange({ ...form, note: event.target.value });
            }}
          />
          <FieldDescription id={noteHintId} className="text-caption">
            {t('noAccess.noteHint', { count: note.length, max: NO_ACCESS_NOTE_MAX })}
          </FieldDescription>
        </Field>
      </form>
    </ConfirmDialog>
  );
}

type RadioRowProps = {
  name: string;
  label: string;
  isChecked: boolean;
  onSelect: () => void;
};

function RadioRow({ name, label, isChecked, onSelect }: RadioRowProps) {
  return (
    <label className="flex min-h-11 items-center gap-3 border-b border-border-subtle text-small last-of-type:border-b-0 has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
      <input
        type="radio"
        name={name}
        checked={isChecked}
        onChange={onSelect}
        className="size-5 shrink-0 accent-primary outline-none"
      />
      {label}
    </label>
  );
}
