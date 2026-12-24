import { useIsMutating } from '@tanstack/react-query';
import { SendIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { inspectionEditKeys, useCheckBeforeSending } from '../api/field-inspection.queries';
import type { SendCheck, Workspace } from '../field-inspection.types';
import { isRequestReplaced, missingPublication } from '../field-inspection.utils';
import { OwnerConfirmDialog } from './owner-confirm-dialog';
import { ResubmitDialog, type Resubmission } from './resubmit-dialog';
import { SendNotice } from './send-notice';
import { ShowRequestButton } from './show-request-button';

type SendActionsProps = {
  workspace: Workspace;
  score: number | null;
  canSubmit: boolean;
  unsavedNumber: string | undefined;
  describedBy: string | undefined;
  resubmit: Resubmission;
  isSendPressed: boolean;
  onSendPressedChange: (isPressed: boolean) => void;
  onShowRequest: (() => void) | null;
};

export function SendActions({
  workspace,
  score,
  canSubmit,
  unsavedNumber,
  describedBy,
  resubmit,
  isSendPressed,
  onSendPressedChange,
  onShowRequest,
}: SendActionsProps) {
  const { t } = useTranslation('fieldInspection');
  const { inspection, consent } = workspace;
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [held, setHeld] = useState<SendCheck | null>(null);
  const [checkedScore, setCheckedScore] = useState<number | null>(null);
  const check = useCheckBeforeSending(inspection.id);
  const isRequested = inspection.review_status === 'changes_requested';
  const editKeys = inspectionEditKeys(inspection.id).map((key) => JSON.stringify(key));
  const isSaving =
    useIsMutating({
      predicate: (mutation) => editKeys.includes(JSON.stringify(mutation.options.mutationKey)),
    }) > 0;
  const unsavedMessage =
    check.isError && unsavedNumber !== undefined
      ? t(isRequested ? 'resubmit.unsaved' : 'confirm.unsaved', { number: unsavedNumber })
      : null;

  const startSending = () => {
    setHeld(null);
    resubmit.onReset();
    onSendPressedChange(true);
    check.mutate(
      { requestedAt: isRequested ? inspection.changes_requested_at : null, seenScore: score },
      {
        onSuccess: (result) => {
          if (result.status === 'ready') {
            setCheckedScore(result.score);
            setIsConfirmOpen(true);
          } else {
            setHeld(result);
          }
        },
        onSettled: (result, error) => {
          if (!isRequestReplaced(result, error)) {
            onSendPressedChange(false);
          }
        },
      },
    );
  };

  if (onShowRequest) {
    return (
      <>
        <Alert tone="warning" role="status">
          <AlertDescription className="text-foreground">{t('changes.another')}</AlertDescription>
        </Alert>
        <ShowRequestButton shouldFocus={isSendPressed} onClick={onShowRequest} />
      </>
    );
  }

  return (
    <>
      <SendNotice held={held} score={score} unsavedMessage={unsavedMessage} />
      <Button
        type="button"
        className="w-full"
        disabled={!canSubmit || check.isPending}
        aria-busy={check.isPending}
        aria-describedby={describedBy}
        onClick={startSending}
      >
        <SendIcon aria-hidden />
        {check.isPending
          ? t('resubmit.saving')
          : t(isRequested ? 'resubmit.action' : 'aside.submit')}
      </Button>
      {consent !== null || missingPublication(workspace) ? null : (
        <p className="text-center text-caption text-muted-foreground">{t('aside.notSigned')}</p>
      )}
      {isRequested ? (
        <ResubmitDialog
          resubmit={resubmit}
          seenScore={checkedScore}
          unsavedNumber={unsavedNumber}
          isSaving={isSaving}
          isOpen={isConfirmOpen}
          onOpenChange={setIsConfirmOpen}
          onHeld={setHeld}
        />
      ) : (
        <OwnerConfirmDialog
          inspectionId={inspection.id}
          ownerName={consent?.signer_name ?? inspection.access_name}
          seenScore={checkedScore}
          unsavedNumber={unsavedNumber}
          isSaving={isSaving}
          isOpen={isConfirmOpen}
          onOpenChange={setIsConfirmOpen}
          onHeld={setHeld}
        />
      )}
    </>
  );
}
