import { cva } from 'class-variance-authority';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { localizedText } from '@/i18n/localized';
import type { ReportQuestion } from '../inspection-report.types';
import { ReportPhotos } from './report-photos';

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

type ReportQuestionItemProps = {
  question: ReportQuestion;
  number: number;
  links: Partial<Record<string, string>> | undefined;
  isLoadingLinks: boolean;
  onPhotoFailed: () => void;
};

export function ReportQuestionItem({
  question,
  number,
  links,
  isLoadingLinks,
  onPhotoFailed,
}: ReportQuestionItemProps) {
  const { t, i18n } = useTranslation('inspectionReport');
  const titleId = useId();

  return (
    <article aria-labelledby={titleId} className="flex flex-col gap-2 px-3.5 py-3 md:px-4.5">
      <h4 id={titleId} className="text-body-sm leading-snug font-bold">
        {t('question.title', {
          number,
          text: localizedText(question.text_ro, question.text_en, i18n.language),
        })}
      </h4>
      {question.answer ? (
        <span className={answerVariants({ answer: question.answer })}>
          {t(`question.answers.${question.answer}`)}
        </span>
      ) : null}
      {question.note ? (
        <div className="flex flex-col gap-0.5 rounded-md bg-background px-3 py-2">
          <span className="text-meta font-bold text-muted-foreground">{t('question.note')}</span>
          <p className="text-body-sm leading-copy wrap-anywhere whitespace-pre-line">
            {question.note}
          </p>
        </div>
      ) : null}
      {question.photos.length > 0 ? (
        <ReportPhotos
          photos={question.photos}
          questionNumber={number}
          links={links}
          isLoading={isLoadingLinks}
          onPhotoFailed={onPhotoFailed}
        />
      ) : null}
    </article>
  );
}
