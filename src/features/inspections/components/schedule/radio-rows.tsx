import { useId } from 'react';
import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field';

type RadioRowsProps<Value extends string> = {
  legend: string;
  options: readonly { value: Value; label: string }[];
  value: Value | null;
  error: string | null;
  isDisabled?: boolean;
  onChange: (value: Value) => void;
};

export function RadioRows<Value extends string>({
  legend,
  options,
  value,
  error,
  isDisabled = false,
  onChange,
}: RadioRowsProps<Value>) {
  const name = useId();
  return (
    <FieldSet disabled={isDisabled} className="min-w-0 gap-0">
      <FieldLegend variant="label">{legend}</FieldLegend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-11 items-center gap-3 border-b border-border-subtle text-small last-of-type:border-b-0 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            onChange={() => {
              onChange(option.value);
            }}
            className="size-5 shrink-0 accent-primary outline-none"
          />
          {option.label}
        </label>
      ))}
      {error === null ? null : <FieldError>{error}</FieldError>}
    </FieldSet>
  );
}
