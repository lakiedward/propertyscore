import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SegmentedControl } from '@/components/forms/segmented-control';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useErrorMessage } from '@/i18n/error-message';
import { useValidationMessage } from '@/i18n/validation';
import { AppError } from '@/lib/errors';
import {
  useInvalidateBookingChanges,
  useResolveMissedInspection,
} from '../../api/inspections.queries';
import { missedVisitSchema, type MissedVisitValues } from '../../booking.schemas';
import {
  MISSED_VISIT_ACTIONS,
  MISSED_VISIT_CODES,
  type MissedVisitAction,
} from '../../inspection.types';
import { isSaveUncertain, isVisitChanged } from '../../inspection.utils';
import { InspectionDatePicker } from '../inspection-date-picker';
import { VisitReasonField } from '../visit-reason-field';

type MissedVisitFormProps = {
  visit: { id: string; city_id: string; city_name: string };
  onDone: () => void;
};

export function MissedVisitForm({ visit, onDone }: MissedVisitFormProps) {
  const { t } = useTranslation('inspections');
  const errorMessage = useErrorMessage();
  const validationMessage = useValidationMessage();
  const titleId = useId();
  const codeId = useId();
  const resolve = useResolveMissedInspection();
  const invalidate = useInvalidateBookingChanges();
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [isTaken, setIsTaken] = useState(false);
  const reasonDrafts = useRef<Record<MissedVisitAction, string>>({ move: '', cancel: '' });
  const form = useForm<MissedVisitValues>({
    resolver: zodResolver(missedVisitSchema),
    defaultValues: { action: 'move', code: '', reason: '' },
  });
  const action = useWatch({ control: form.control, name: 'action' });
  const isMove = action === 'move';
  const isTakenError = resolve.error instanceof AppError && resolve.error.reason === 'slot_taken';

  const handleSubmit = form.handleSubmit(({ code, reason }) => {
    if (code === '' || resolve.isPending || (isMove && startsAt === null)) {
      return;
    }
    resolve.mutate(
      { inspectionId: visit.id, code, reason, startsAt: isMove ? startsAt : null },
      {
        onSuccess: ({ hasInspector }) => {
          toast.success(
            !isMove
              ? t('appointments.cancel.done')
              : hasInspector === null
                ? t('appointments.reschedule.done')
                : hasInspector
                  ? t('schedule.missed.movedKept')
                  : t('schedule.missed.movedUnassigned'),
          );
          onDone();
        },
        onError: (error) => {
          if (error instanceof AppError && error.reason === 'slot_taken') {
            setStartsAt(null);
            setIsTaken(true);
            void invalidate();
          }
          if (isVisitChanged(error)) {
            toast.error(t('schedule.visitChanged'));
            void invalidate();
            onDone();
          }
        },
      },
    );
  });

  return (
    <form
      aria-labelledby={titleId}
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <h3 id={titleId} className="text-h4 font-bold">
        {t('schedule.missed.formTitle')}
      </h3>
      <Controller
        name="action"
        control={form.control}
        render={({ field }) => (
          <SegmentedControl
            ariaLabel={t('schedule.missed.actionLabel')}
            size="control"
            isFullWidth
            value={field.value}
            onChange={(next) => {
              reasonDrafts.current[field.value] = form.getValues('reason');
              form.setValue('reason', reasonDrafts.current[next]);
              form.clearErrors();
              field.onChange(next);
              const code = form.getValues('code');
              if (!MISSED_VISIT_CODES[next].some((option) => option === code)) {
                form.setValue('code', '');
              }
            }}
            options={MISSED_VISIT_ACTIONS.map((value) => ({
              value,
              label: t(`schedule.missed.action.${value}`),
            }))}
          />
        )}
      />
      <Controller
        name="code"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={codeId}>{t('schedule.missed.code')}</FieldLabel>
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger
                id={codeId}
                ref={field.ref}
                className="w-full"
                aria-invalid={fieldState.invalid}
              >
                <SelectValue placeholder={t('schedule.missed.chooseCode')} />
              </SelectTrigger>
              <SelectContent>
                {MISSED_VISIT_CODES[action].map((code) => (
                  <SelectItem key={code} value={code}>
                    {t(`schedule.cancelCode.${code}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError>{validationMessage(fieldState.error?.message)}</FieldError>
          </Field>
        )}
      />
      <Controller
        name="reason"
        control={form.control}
        render={({ field, fieldState }) => (
          <VisitReasonField
            label={isMove ? t('schedule.missed.moveReason') : t('schedule.cancel.reason')}
            field={field}
            fieldState={fieldState}
          />
        )}
      />
      <Alert tone="warning">
        <AlertDescription>{t('schedule.missed.callFirst')}</AlertDescription>
      </Alert>
      {isMove ? (
        <InspectionDatePicker
          cityId={visit.city_id}
          cityName={visit.city_name}
          startsAt={startsAt}
          isStartTaken={isTaken}
          onPick={(value) => {
            setStartsAt(value);
            setIsTaken(false);
          }}
        />
      ) : null}
      {resolve.isError && !isTakenError && !isVisitChanged(resolve.error) ? (
        <Alert tone="error">
          <AlertDescription>
            {isSaveUncertain(resolve.error)
              ? t('schedule.saveUncertain')
              : errorMessage(resolve.error)}
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="ghost" disabled={resolve.isPending} onClick={onDone}>
          {t('schedule.cancel.back')}
        </Button>
        <Button
          type="submit"
          variant={isMove ? 'default' : 'destructive'}
          disabled={resolve.isPending || (isMove && startsAt === null)}
          loading={resolve.isPending}
        >
          {isMove ? t('schedule.missed.move') : t('schedule.missed.action.cancel')}
        </Button>
      </div>
    </form>
  );
}
