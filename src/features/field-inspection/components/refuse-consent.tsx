import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { CircleSlashIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useErrorMessage } from '@/i18n/error-message';
import { formatDateTime } from '@/i18n/format';
import { bucharestDay, canStartAt, startWindowOpensAt } from '@/lib/bucharest-time';
import { startInspectionKey } from '../api/field-inspection.queries';
import { noAccessKey } from '../api/no-access.queries';
import {
  refuseConsentKey,
  useForgetVisit,
  useRefuseConsent,
  type RefusalOutcome,
} from '../api/refuse-consent.queries';
import type { WorkspaceInspection } from '../field-inspection.types';

const NOTE_MAX = 300;

type RefuseConsentProps = {
  inspection: WorkspaceInspection;
  now: Date;
};

export function RefuseConsent({ inspection, now }: RefuseConsentProps) {
  const { t } = useTranslation('fieldInspection');
  const errorMessage = useErrorMessage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formId = useId();
  const noteId = useId();
  const noteHintId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const isSigning = useIsMutating({ mutationKey: startInspectionKey(inspection.id) }) > 0;
  const isMarking = useIsMutating({ mutationKey: noAccessKey(inspection.id) }) > 0;
  const refuse = useRefuseConsent(inspection);
  const forgetVisit = useForgetVisit(inspection.id);
  const isPossible = canStartAt(inspection.starts_at, now);
  const isPastDay = bucharestDay(now) > bucharestDay(new Date(inspection.starts_at));

  const leave = async (message: string, tone: 'success' | 'error') => {
    toast[tone](message);
    forgetVisit.dropFromAgenda();
    await navigate({ to: '/field' });
    forgetVisit.reload();
  };

  const settle = async (outcome: RefusalOutcome) => {
    switch (outcome.kind) {
      case 'refused':
        await leave(t('refuse.done'), 'success');
        return;
      case 'unavailable':
        setIsOpen(false);
        return;
      case 'started':
        toast.error(t('refuse.started'));
        setIsOpen(false);
        return;
      case 'moved':
        toast.error(t('refuse.moved', { date: formatDateTime(outcome.startsAt) }));
        setIsOpen(false);
        return;
      case 'stuckSignature':
        setFailure(t('refuse.stuckSignature'));
        return;
      case 'signatureNotDeleted':
        setFailure(t('refuse.signatureNotDeleted'));
        return;
      case 'unknown':
        setFailure(t('refuse.unknown'));
        return;
      case 'notSaved':
        setFailure(t('refuse.notSaved'));
        return;
      case 'rejected':
        setFailure(errorMessage(outcome.error));
    }
  };

  const handleRefuse = async () => {
    const isBusy =
      queryClient.isMutating({ mutationKey: refuseConsentKey(inspection.id) }) > 0 ||
      queryClient.isMutating({ mutationKey: startInspectionKey(inspection.id) }) > 0 ||
      queryClient.isMutating({ mutationKey: noAccessKey(inspection.id) }) > 0;
    if (isBusy) {
      return;
    }
    setFailure(null);
    await settle(await refuse.mutateAsync(note.trim()));
  };

  return (
    <div className="mt-1.5 flex flex-col gap-2 border-t border-border-subtle pt-4">
      <p className="text-small text-muted-foreground">
        {isPastDay
          ? t('refuse.past')
          : isPossible
            ? t('refuse.text')
            : t('refuse.opensAt', {
                date: formatDateTime(startWindowOpensAt(inspection.starts_at)),
              })}
      </p>
      <ConfirmDialog
        isOpen={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          setFailure(null);
        }}
        tone="destructive"
        title={t('refuse.dialogTitle')}
        description={t('refuse.dialogText')}
        confirmLabel={t('refuse.confirm')}
        pendingLabel={t('refuse.pending')}
        confirmIcon={CircleSlashIcon}
        isPending={refuse.isPending}
        formId={formId}
        trigger={
          <Button
            type="button"
            variant="outlineDestructive"
            className="w-full self-start sm:w-auto"
            disabled={!isPossible || isSigning || isMarking}
          >
            <CircleSlashIcon aria-hidden />
            {t('refuse.open')}
          </Button>
        }
      >
        <form
          id={formId}
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void handleRefuse();
          }}
        >
          <Field>
            <FieldLabel htmlFor={noteId}>{t('refuse.note')}</FieldLabel>
            <Textarea
              id={noteId}
              value={note}
              maxLength={NOTE_MAX}
              readOnly={refuse.isPending}
              aria-describedby={noteHintId}
              onChange={(event) => {
                setNote(event.target.value);
              }}
            />
            <FieldDescription id={noteHintId} className="text-caption">
              {t('refuse.noteHint', { count: note.length, max: NOTE_MAX })}
            </FieldDescription>
          </Field>
          {failure === null ? null : (
            <Alert tone="error">
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          )}
        </form>
      </ConfirmDialog>
    </div>
  );
}
