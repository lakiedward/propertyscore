import { cva } from 'class-variance-authority';
import { MessageSquarePlusIcon, TriangleAlertIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/feedback/status-pill';
import { Button } from '@/components/ui/button';
import { localizedText } from '@/i18n/localized';
import type { NumberedQuestion } from '@/lib/question-numbering';
import type {
  ReviewAnswer,
  ReviewGap,
  ReviewMedia,
  ReviewNote,
  ReviewQuestion as Question,
} from '../inspection-review.types';
import { NoteField } from './note-field';
import { ReviewMediaList } from './review-media-list';

const answerVariants = cva(
  'w-fit rounded-full px-2.5 py-1 text-meta font-extrabold text-primary-foreground',
  {
    variants: {
      answer: {
        good: 'bg-answer-good',
        acceptable: 'bg-answer-ok',
        problem: 'bg-answer-problem',
        not_applicable: 'bg-answer-na',
      },
    },
  },
);

type ReviewQuestionProps = {
  question: NumberedQuestion<Question>;
  answer: ReviewAnswer | undefined;
  media: readonly ReviewMedia[];
  urls: Partial<Record<string, string>>;
  missing: readonly ReviewGap[];
  notes: readonly ReviewNote[];
  isChanged: boolean;
  isEditable: boolean;
  draft: string | undefined;
  onDraftChange: (text: string) => void;
  onDraftRemove: () => void;
  onPhotoFailed: (path: string) => void;
};

export function ReviewQuestion({
  question,
  answer,
  media,
  urls,
  missing,
  notes,
  isChanged,
  isEditable,
  draft,
  onDraftChange,
  onDraftRemove,
  onPhotoFailed,
}: ReviewQuestionProps) {
  const { t, i18n } = useTranslation(['inspectionReview', 'fieldInspection']);
  const titleId = useId();
  const [isNoteAdded, setIsNoteAdded] = useState(false);

  return (
    <article aria-labelledby={titleId} className="flex flex-col gap-2.5 px-3.5 py-3.5 md:px-4.5">
      <div className="flex flex-col gap-1.5">
        <h4 id={titleId} className="text-body-sm leading-snug font-bold">
          {t('question.title', {
            number: question.number,
            text: localizedText(question.text_ro, question.text_en, i18n.language),
          })}
        </h4>
        <div className="flex flex-wrap items-center gap-2">
          {answer?.answer ? (
            <span className={answerVariants({ answer: answer.answer })}>
              {t(`fieldInspection:question.answers.${answer.answer}`)}
            </span>
          ) : null}
          {isChanged ? <StatusPill shape="tag" tone="info" label={t('question.changed')} /> : null}
          <span className="text-caption text-muted-foreground">
            {t(`fieldInspection:question.requirement.${question.required_media}`)}
          </span>
        </div>
        {missing.map((gap) => (
          <p
            key={gap.missing}
            className="flex items-center gap-1.5 text-small font-bold text-warning"
          >
            <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
            {t(`question.missing.${gap.missing}`)}
          </p>
        ))}
      </div>
      {answer?.note ? (
        <div className="flex flex-col gap-0.5 rounded-md bg-background px-3 py-2">
          <span className="text-meta font-bold text-muted-foreground">
            {t('question.inspectorNote')}
          </span>
          <p className="text-body-sm leading-copy wrap-anywhere whitespace-pre-line">
            {answer.note}
          </p>
        </div>
      ) : null}
      {media.length > 0 ? (
        <ReviewMediaList
          media={media}
          urls={urls}
          questionNumber={question.number}
          onPhotoFailed={onPhotoFailed}
        />
      ) : null}
      {notes.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {notes.map((note) => (
            <li key={note.id} className="border-l-3 border-border-strong pl-2.5 text-small">
              <span className="block text-meta font-bold text-muted-foreground">
                {t('rounds.round', { round: note.round })}
              </span>
              <span className="wrap-anywhere whitespace-pre-line">{note.body}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {isEditable ? (
        draft === undefined ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t('question.addNoteTo', { number: question.number })}
            onClick={() => {
              setIsNoteAdded(true);
              onDraftChange('');
            }}
            className="touch-target self-start px-2"
          >
            <MessageSquarePlusIcon aria-hidden />
            {t('question.addNote')}
          </Button>
        ) : (
          <NoteField
            label={t('question.noteLabel', { number: question.number })}
            value={draft}
            hasAutoFocus={isNoteAdded}
            onChange={onDraftChange}
            action={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t('question.removeNoteFrom', { number: question.number })}
                onClick={onDraftRemove}
                className="touch-target px-2"
              >
                {t('question.removeNote')}
              </Button>
            }
          />
        )
      ) : null}
    </article>
  );
}
