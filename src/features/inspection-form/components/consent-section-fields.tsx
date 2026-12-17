import { ChevronDownIcon, Trash2Icon } from 'lucide-react';
import { useId, useState } from 'react';
import { Controller, useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useValidationMessage } from '@/i18n/validation';
import { BELOW_LG_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import type { ConsentSectionsValues } from '../inspection-form.schemas';
import type { Locale } from '@/i18n/i18n';
import { GrowingTextInput } from './growing-text-input';

type ConsentSectionFieldsProps = {
  index: number;
  language: Locale;
  control: Control<ConsentSectionsValues>;
  isEditable: boolean;
  onRemove: () => void;
};

export function ConsentSectionFields({
  index,
  language,
  control,
  isEditable,
  onRemove,
}: ConsentSectionFieldsProps) {
  const { t } = useTranslation('inspectionForm');
  const validationMessage = useValidationMessage();
  const baseId = useId();
  const isNarrow = useMediaQuery(BELOW_LG_QUERY);
  const [isOpen, setIsOpen] = useState(true);
  const title = useWatch({ control, name: `sections.${index}.title_${language}` });
  const fields = [
    { name: `title_${language}`, label: t('consent.fields.title'), isLong: false },
    { name: `text_${language}`, label: t('consent.fields.text'), isLong: true },
    { name: `check_${language}`, label: t('consent.fields.check'), isLong: false },
  ] as const;

  const label = (
    <span id={`${baseId}-title`} className="text-eyebrow font-bold text-muted-foreground uppercase">
      {t('consent.section', { number: index + 1 })}
    </span>
  );

  return (
    <Collapsible asChild open={!isNarrow || isOpen} onOpenChange={setIsOpen}>
      <section
        aria-labelledby={`${baseId}-title`}
        className="flex flex-col gap-3 rounded-lg border border-card bg-card px-4.5 py-4 shadow-card-soft"
      >
        <div className="flex items-center justify-between gap-2">
          {isNarrow ? (
            <CollapsibleTrigger className="flex min-h-touch min-w-0 flex-1 items-center gap-2 rounded-md text-left focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none">
              <span className="flex min-w-0 flex-1 flex-col">
                {label}
                {isOpen || !title ? null : (
                  <span className="truncate text-small text-foreground">{title}</span>
                )}
              </span>
              <ChevronDownIcon
                aria-hidden
                className={cn(
                  'size-5 shrink-0 text-brand transition-transform duration-(--duration-fast)',
                  isOpen && 'rotate-180',
                )}
              />
            </CollapsibleTrigger>
          ) : (
            label
          )}
          {isEditable ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('consent.removeSection', { number: index + 1 })}
              onClick={onRemove}
            >
              <Trash2Icon aria-hidden />
            </Button>
          ) : null}
        </div>
        <CollapsibleContent className="flex flex-col gap-3">
          {fields.map((item) => (
            <Controller
              key={item.name}
              name={`sections.${index}.${item.name}`}
              control={control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`${baseId}-${item.name}`}>{item.label}</FieldLabel>
                  {item.isLong ? (
                    <Textarea
                      {...field}
                      id={`${baseId}-${item.name}`}
                      lang={language}
                      disabled={!isEditable}
                      aria-invalid={fieldState.invalid}
                      className="min-h-37.5"
                    />
                  ) : (
                    <GrowingTextInput
                      {...field}
                      id={`${baseId}-${item.name}`}
                      lang={language}
                      disabled={!isEditable}
                      aria-invalid={fieldState.invalid}
                    />
                  )}
                  <FieldError>{validationMessage(fieldState.error?.message)}</FieldError>
                </Field>
              )}
            />
          ))}
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}
