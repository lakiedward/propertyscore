import { useId } from 'react';
import type {
  ControllerFieldState,
  ControllerRenderProps,
  FieldValues,
  Path,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useValidationMessage } from '@/i18n/validation';
import { CANCEL_REASON_MAX } from '../booking.schemas';

type VisitReasonFieldProps<Values extends FieldValues, Name extends Path<Values>> = {
  label: string;
  field: ControllerRenderProps<Values, Name>;
  fieldState: ControllerFieldState;
  isReadOnly?: boolean;
  hint?: string;
};

export function VisitReasonField<Values extends FieldValues, Name extends Path<Values>>({
  label,
  field,
  fieldState,
  isReadOnly = false,
  hint,
}: VisitReasonFieldProps<Values, Name>) {
  const { t } = useTranslation('inspections');
  const validationMessage = useValidationMessage();
  const id = useId();
  const countId = useId();
  const count = String(field.value).length;

  return (
    <Field data-invalid={fieldState.invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        {...field}
        id={id}
        maxLength={CANCEL_REASON_MAX}
        readOnly={isReadOnly}
        aria-invalid={fieldState.invalid}
        aria-describedby={countId}
      />
      <span id={countId} className="text-caption text-muted-foreground tabular-nums">
        {t('schedule.reasonCount', { count, max: CANCEL_REASON_MAX })}
      </span>
      {hint ? <span className="text-caption text-muted-foreground">{hint}</span> : null}
      <FieldError>{validationMessage(fieldState.error?.message)}</FieldError>
    </Field>
  );
}
