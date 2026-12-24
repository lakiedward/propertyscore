import { SendIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useErrorMessage } from '@/i18n/error-message';
import type { SendCheck } from '../field-inspection.types';

export type Resubmission = {
  isPending: boolean;
  error: Error | null;
  onReset: () => void;
  onConfirm: (seenScore: number | null, onHeld: (check: SendCheck) => void) => void;
};

type ResubmitDialogProps = {
  resubmit: Resubmission;
  seenScore: number | null;
  unsavedNumber: string | undefined;
  isSaving: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onHeld: (check: SendCheck) => void;
};

export function ResubmitDialog({
  resubmit,
  seenScore,
  unsavedNumber,
  isSaving,
  isOpen,
  onOpenChange,
  onHeld,
}: ResubmitDialogProps) {
  const { t } = useTranslation('fieldInspection');
  const errorMessage = useErrorMessage();

  const handleOpenChange = (open: boolean) => {
    resubmit.onReset();
    onOpenChange(open);
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      title={t('resubmit.title')}
      description={t('resubmit.text')}
      confirmLabel={t(isSaving ? 'resubmit.saving' : 'resubmit.action')}
      pendingLabel={t('confirm.confirming')}
      isConfirmDisabled={isSaving}
      confirmIcon={SendIcon}
      isPending={resubmit.isPending}
      onConfirm={() => {
        resubmit.onConfirm(seenScore, (check) => {
          onHeld(check);
          onOpenChange(false);
        });
      }}
    >
      {resubmit.error ? (
        <Alert tone="error">
          <AlertDescription>
            {unsavedNumber === undefined
              ? errorMessage(resubmit.error)
              : t('resubmit.unsaved', { number: unsavedNumber })}
          </AlertDescription>
        </Alert>
      ) : null}
    </ConfirmDialog>
  );
}
