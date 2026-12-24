import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { fieldInspectionQueries } from '../api/field-inspection.queries';
import type { UnsavedAnswer, WorkspaceAnswer } from '../field-inspection.types';

type ChangedElsewhereProps = {
  inspectionId: string;
  answer: WorkspaceAnswer | undefined;
  unsaved: UnsavedAnswer;
  note: string;
  onKeepOwn: (savedVersion: number) => void;
  onTakeSaved: () => void;
};

export function ChangedElsewhere({
  inspectionId,
  answer,
  unsaved,
  note,
  onKeepOwn,
  onTakeSaved,
}: ChangedElsewhereProps) {
  const { t } = useTranslation('fieldInspection');
  const { t: tCommon } = useTranslation('common');
  const { dataUpdatedAt, isFetching, refetch } = useQuery(
    fieldInspectionQueries.workspace(inspectionId),
  );
  const isReadAgain = dataUpdatedAt >= unsaved.refusedAt;
  const saved = isReadAgain && answer && answer.version > unsaved.baseVersion ? answer : null;

  return (
    <Alert tone="warning" className="gap-2 px-3 py-3">
      <AlertDescription className="text-small text-foreground">
        {t('question.changed.text')}
      </AlertDescription>
      {saved ? (
        <>
          <div className="flex flex-col gap-1 text-small font-bold">
            <span>
              {t('question.changed.savedAnswer', {
                answer: t(
                  saved.answer ? `question.answers.${saved.answer}` : 'question.changed.none',
                ),
              })}
            </span>
            {saved.note !== note ? (
              <span className="wrap-anywhere whitespace-pre-line">
                {t('question.changed.savedNote', {
                  note: saved.note === '' ? t('question.changed.noNote') : saved.note,
                })}
              </span>
            ) : null}
          </div>
          <div className="flex flex-col gap-2 @xl:flex-row">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                onKeepOwn(saved.version);
              }}
            >
              {t('question.changed.keepOwn')}
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={onTakeSaved}>
              {t('question.changed.takeSaved')}
            </Button>
          </div>
        </>
      ) : isFetching ? (
        <span role="status" className="text-small text-muted-foreground">
          {tCommon('pages.loading')}
        </span>
      ) : (
        <>
          <span role="status" className="text-small">
            {t('question.changed.loadError')}
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 justify-self-start"
            onClick={() => void refetch()}
          >
            {tCommon('actions.retry')}
          </Button>
        </>
      )}
    </Alert>
  );
}
