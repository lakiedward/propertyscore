import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheckIcon, TriangleAlertIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldContent, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { useErrorMessage } from '@/i18n/error-message';
import { useValidationMessage } from '@/i18n/validation';
import { approveFormSchema, type ApproveFormValues } from '../inspection-review.schemas';

type ApproveDialogProps = {
  isOpen: boolean;
  isPending: boolean;
  unsentCount: number;
  onOpenChange: (isOpen: boolean) => void;
  onApprove: () => Promise<void>;
};

export function ApproveDialog({
  isOpen,
  isPending,
  unsentCount,
  onOpenChange,
  onApprove,
}: ApproveDialogProps) {
  const { t } = useTranslation('inspectionReview');
  const errorMessage = useErrorMessage();
  const validationMessage = useValidationMessage();
  const formId = useId();
  const checkId = useId();
  const [formError, setFormError] = useState<unknown>(null);
  const form = useForm<ApproveFormValues>({
    resolver: zodResolver(approveFormSchema),
    defaultValues: { isContentChecked: false },
  });

  const handleSubmit = form.handleSubmit(async () => {
    setFormError(null);
    try {
      await onApprove();
    } catch (error) {
      setFormError(error);
    }
  });

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          form.reset();
          setFormError(null);
        }
        onOpenChange(open);
      }}
      title={t('approve.title')}
      description={t('approve.text')}
      confirmLabel={t('approve.confirm')}
      pendingLabel={t('approve.pending')}
      confirmIcon={CircleCheckIcon}
      isPending={isPending}
      formId={formId}
    >
      <form id={formId} onSubmit={(event) => void handleSubmit(event)} noValidate>
        <FieldGroup>
          {unsentCount > 0 ? (
            <Alert tone="warning">
              <TriangleAlertIcon aria-hidden />
              <AlertDescription className="font-bold text-foreground">
                {t('approve.unsent', { count: unsentCount })}
              </AlertDescription>
            </Alert>
          ) : null}
          {formError ? (
            <Alert tone="error">
              <AlertDescription>{errorMessage(formError)}</AlertDescription>
            </Alert>
          ) : null}
          <Controller
            name="isContentChecked"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field orientation="horizontal" data-invalid={fieldState.invalid}>
                <Checkbox
                  id={checkId}
                  ref={field.ref}
                  checked={field.value}
                  onCheckedChange={(state) => {
                    field.onChange(state === true);
                  }}
                  onBlur={field.onBlur}
                  aria-invalid={fieldState.invalid}
                  className="mt-0.5"
                />
                <FieldContent>
                  <FieldLabel htmlFor={checkId} className="text-body-sm leading-normal">
                    {t('approve.check')}
                  </FieldLabel>
                  <FieldError>{validationMessage(fieldState.error?.message)}</FieldError>
                </FieldContent>
              </Field>
            )}
          />
        </FieldGroup>
      </form>
    </ConfirmDialog>
  );
}
