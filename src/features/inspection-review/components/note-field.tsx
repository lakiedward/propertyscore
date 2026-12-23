import { useId, type ReactNode } from 'react';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { REVIEW_NOTE_MAX } from '../inspection-review.schemas';

type NoteFieldProps = {
  label: string;
  description?: string;
  value: string;
  isDisabled?: boolean;
  hasAutoFocus?: boolean;
  action?: ReactNode;
  onChange: (value: string) => void;
};

function focusField(field: HTMLTextAreaElement | null) {
  field?.focus();
}

export function NoteField({
  label,
  description,
  value,
  isDisabled = false,
  hasAutoFocus = false,
  action,
  onChange,
}: NoteFieldProps) {
  const id = useId();

  return (
    <Field>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {action}
      </div>
      <Textarea
        id={id}
        value={value}
        maxLength={REVIEW_NOTE_MAX}
        disabled={isDisabled}
        ref={hasAutoFocus ? focusField : undefined}
        aria-describedby={description ? `${id}-hint` : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="scroll-mb-32"
      />
      {description ? <FieldDescription id={`${id}-hint`}>{description}</FieldDescription> : null}
    </Field>
  );
}
