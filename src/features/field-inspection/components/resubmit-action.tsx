import { SendIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useErrorMessage } from '@/i18n/error-message';

export type Resubmission = {
  isPending: boolean;
  error: Error | null;
  onReset: () => void;
  onConfirm: () => void;
};

type ResubmitActionProps = {
  resubmit: Resubmission;
  unsavedNumber: string | undefined;
  isSaving: boolean;
  isDisabled: boolean;
  describedBy: string | undefined;
};

export function ResubmitAction({
  resubmit,
  unsavedNumber,
  isSaving,
  isDisabled,
  describedBy,
}: ResubmitActionProps) {
  const { t } = useTranslation('fieldInspection');
  const errorMessage = useErrorMessage();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        className="w-full"
        disabled={isDisabled}
        aria-describedby={describedBy}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <SendIcon aria-hidden />
        {t('resubmit.action')}
      </Button>
      <ConfirmDialog
        isOpen={isOpen}
        onOpenChange={(open) => {
          resubmit.onReset();
          setIsOpen(open);
        }}
        title={t('resubmit.title')}
        description={t('resubmit.text')}
        confirmLabel={t(isSaving ? 'resubmit.saving' : 'resubmit.action')}
        pendingLabel={t('confirm.confirming')}
        isConfirmDisabled={isSaving}
        confirmIcon={SendIcon}
        isPending={resubmit.isPending}
        onConfirm={resubmit.onConfirm}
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
    </>
  );
}
