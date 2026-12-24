import { useId } from 'react';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

type TimeFieldProps = {
  label: string;
  value: string;
  error: string | null;
  isDisabled?: boolean;
  onChange: (value: string) => void;
};

export function TimeField({ label, value, error, isDisabled = false, onChange }: TimeFieldProps) {
  const id = useId();
  const errorId = useId();
  return (
    <Field data-invalid={error !== null}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="time"
        value={value}
        disabled={isDisabled}
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : errorId}
        className="w-36 tabular-nums"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {error === null ? null : <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}
