import { TriangleAlertIcon, Undo2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { FieldError } from '@/components/ui/field';
import { useErrorMessage } from '@/i18n/error-message';
import type { NoteDrafts } from '../inspection-review.types';
import { GENERAL_NOTE_KEY, toNotesPayload } from '../inspection-review.utils';
import { NoteField } from './note-field';

type SendBackDialogProps = {
  isOpen: boolean;
  isPending: boolean;
  isInspectorActive: boolean;
  drafts: NoteDrafts;
  numbers: ReadonlyMap<string, string>;
  onDraftChange: (key: string, text: string) => void;
  onOpenChange: (isOpen: boolean) => void;
  onSend: () => Promise<void>;
};

export function SendBackDialog({
  isOpen,
  isPending,
  isInspectorActive,
  drafts,
  numbers,
  onDraftChange,
  onOpenChange,
  onSend,
}: SendBackDialogProps) {
  const { t } = useTranslation('inspectionReview');
  const errorMessage = useErrorMessage();
  const [formError, setFormError] = useState<unknown>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [sentDrafts, setSentDrafts] = useState<NoteDrafts>(drafts);
  const shownDrafts = isPending ? sentDrafts : drafts;
  const notes = toNotesPayload(shownDrafts);
  const questionNotes = notes.flatMap((note) =>
    note.question_id
      ? [{ id: note.question_id, number: numbers.get(note.question_id) ?? '', body: note.body }]
      : [],
  );
  const isEmpty = notes.length === 0;

  const handleSend = async () => {
    setIsSubmitted(isEmpty);
    setFormError(null);
    if (isEmpty) {
      return;
    }
    setSentDrafts(drafts);
    try {
      await onSend();
    } catch (error) {
      setFormError(error);
    }
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setFormError(null);
          setIsSubmitted(false);
        }
        onOpenChange(open);
      }}
      title={t('sendBack.title')}
      description={t('sendBack.text')}
      confirmLabel={t('sendBack.confirm')}
      pendingLabel={t('sendBack.pending')}
      confirmIcon={Undo2Icon}
      isPending={isPending}
      isConfirmDisabled={!isInspectorActive}
      onConfirm={() => void handleSend()}
    >
      <div className="flex flex-col gap-3.5">
        {isInspectorActive ? null : (
          <Alert tone="warning">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle className="font-bold">{t('sendBack.inactive')}</AlertTitle>
          </Alert>
        )}
        {formError && isInspectorActive ? (
          <Alert tone="error">
            <AlertDescription>{errorMessage(formError)}</AlertDescription>
          </Alert>
        ) : null}
        <NoteField
          label={t('sendBack.general')}
          value={shownDrafts[GENERAL_NOTE_KEY] ?? ''}
          isDisabled={isPending}
          onChange={(text) => {
            onDraftChange(GENERAL_NOTE_KEY, text);
          }}
        />
        {isSubmitted && isEmpty ? <FieldError>{t('sendBack.empty')}</FieldError> : null}
        {questionNotes.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-small font-bold">
              {t('sendBack.questions', { count: questionNotes.length })}
            </span>
            <ul className="flex flex-col gap-1.5">
              {questionNotes.map((note) => (
                <li key={note.id} className="border-l-3 border-border-strong pl-2.5 text-small">
                  <span className="block text-meta font-bold text-muted-foreground">
                    {t('rounds.question', { number: note.number })}
                  </span>
                  <span className="wrap-anywhere whitespace-pre-line">{note.body}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
