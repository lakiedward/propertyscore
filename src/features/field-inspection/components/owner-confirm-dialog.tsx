import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheckIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useErrorMessage } from '@/i18n/error-message';
import { useValidationMessage } from '@/i18n/validation';
import { applyServerErrors } from '@/lib/forms';
import { useSubmitInspection } from '../api/field-inspection.queries';
import { ownerConfirmSchema, type OwnerConfirmValues } from '../field-inspection.schemas';
import type { SendCheck } from '../field-inspection.types';

type OwnerConfirmDialogProps = {
  inspectionId: string;
  ownerName: string;
  seenScore: number | null;
  unsavedNumber: string | undefined;
  isSaving: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onHeld: (check: SendCheck) => void;
};

export function OwnerConfirmDialog({
  inspectionId,
  ownerName,
  seenScore,
  unsavedNumber,
  isSaving,
  isOpen,
  onOpenChange,
  onHeld,
}: OwnerConfirmDialogProps) {
  const { t } = useTranslation('fieldInspection');
  const validationMessage = useValidationMessage();
  const errorMessage = useErrorMessage();
  const [formError, setFormError] = useState<unknown>(null);
  const [held, setHeld] = useState<SendCheck['status'] | null>(null);
  const formId = useId();
  const nameId = useId();
  const submit = useSubmitInspection(inspectionId);
  const form = useForm<OwnerConfirmValues>({
    resolver: zodResolver(ownerConfirmSchema),
    values: { ownerName },
  });

  const handleSubmit = form.handleSubmit((values) => {
    if (submit.isAlreadySending()) {
      return;
    }
    setFormError(null);
    setHeld(null);
    submit.mutate(
      { ownerName: values.ownerName, seenScore },
      {
        onSuccess: (result) => {
          if (result.status === 'sent') {
            onOpenChange(false);
            return;
          }
          setHeld(result.status);
          if (result.status !== 'unread') {
            onHeld(result);
          }
        },
        onError: (error) => {
          if (!applyServerErrors(form, error)) {
            setFormError(error);
          }
        },
      },
    );
  });

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setFormError(null);
      setHeld(null);
    }
    onOpenChange(open);
  };

  if (held === 'changed' || held === 'incomplete') {
    return (
      <AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('confirm.heldTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('confirm.heldText')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">{t('confirm.back')}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      title={t('confirm.title')}
      description={t('confirm.text')}
      confirmLabel={t(isSaving ? 'resubmit.saving' : 'confirm.confirm')}
      pendingLabel={t('confirm.confirming')}
      isConfirmDisabled={isSaving}
      confirmIcon={CircleCheckIcon}
      isPending={submit.isPending}
      formId={formId}
    >
      <form id={formId} onSubmit={(event) => void handleSubmit(event)} noValidate>
        <FieldGroup>
          {formError ? (
            <Alert tone="error">
              <AlertDescription>
                {unsavedNumber === undefined
                  ? errorMessage(formError)
                  : t('confirm.unsaved', { number: unsavedNumber })}
              </AlertDescription>
            </Alert>
          ) : null}
          {held === 'unread' ? (
            <Alert tone="error">
              <AlertDescription>{t('aside.gradeUnread')}</AlertDescription>
            </Alert>
          ) : null}
          <Controller
            name="ownerName"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={nameId}>{t('confirm.ownerName')}</FieldLabel>
                <Input
                  {...field}
                  id={nameId}
                  autoComplete="off"
                  aria-invalid={fieldState.invalid}
                />
                <FieldError>{validationMessage(fieldState.error?.message)}</FieldError>
              </Field>
            )}
          />
        </FieldGroup>
      </form>
    </ConfirmDialog>
  );
}
