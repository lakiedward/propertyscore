import { useQuery } from '@tanstack/react-query';
import { ArrowRightIcon, MessageSquareWarningIcon } from 'lucide-react';
import { useId, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { CollapsibleSection } from '@/components/layout/collapsible-section';
import { CollapsibleSectionTrigger } from '@/components/layout/collapsible-section-trigger';
import { CollapsibleContent } from '@/components/ui/collapsible';
import { formatDate, formatDateTime } from '@/i18n/format';
import { fieldInspectionQueries } from '../api/field-inspection.queries';
import type { WorkspaceReviewNote } from '../field-inspection.types';
import { splitReviewNotes, type CategoryGroup } from '../field-inspection.utils';
import { QuestionLink } from './question-link';

type ReviewRequestProps = {
  ref: Ref<HTMLElement>;
  inspectionId: string;
  requestedAt: string | null;
  notes: readonly WorkspaceReviewNote[];
  groups: readonly CategoryGroup[];
};

export function ReviewRequest({
  ref,
  inspectionId,
  requestedAt,
  notes,
  groups,
}: ReviewRequestProps) {
  const { t } = useTranslation('fieldInspection');
  const titleId = useId();
  const { current, earlier } = splitReviewNotes(notes, groups);
  const { data: lost } = useQuery(fieldInspectionQueries.lostChanges(inspectionId));
  const lostNumbers = groups
    .flatMap(({ questions }) => questions)
    .filter((question) => lost[question.id] !== undefined)
    .map((question) => question.number);
  const placeOf = (questionId: string | null) => {
    for (const { category, questions } of groups) {
      const question = questions.find((item) => item.id === questionId);
      if (question) {
        return { section: category.key, question };
      }
    }
    return null;
  };

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      className="flex scroll-mt-4 flex-col gap-3 rounded-xl border border-warning-border bg-warning-surface p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <div className="flex items-start gap-2.5">
        <MessageSquareWarningIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 id={titleId} className="text-body-sm font-extrabold">
            {t('changes.title')}
          </h3>
          <p className="text-small">
            {requestedAt
              ? t('changes.textAt', { date: formatDateTime(requestedAt) })
              : t('changes.text')}
          </p>
          {lostNumbers.length > 0 ? (
            <p className="text-small font-bold">
              {t('changes.lost', { numbers: lostNumbers.join(', ') })}
            </p>
          ) : null}
        </div>
      </div>
      <ul className="flex flex-col gap-2">
        {current.map((note) => {
          const place = placeOf(note.question_id);
          return (
            <li key={note.id} className="rounded-lg bg-card px-3 py-2 text-small">
              {place ? (
                <QuestionLink
                  inspectionId={inspectionId}
                  section={place.section}
                  questionId={place.question.id}
                  className="flex min-h-11 items-center justify-between gap-2 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 flex-col">
                    <strong className="text-brand">
                      {t('changes.question', { number: place.question.number })}
                    </strong>
                    <span className="wrap-anywhere whitespace-pre-line">{note.body}</span>
                  </span>
                  <ArrowRightIcon aria-hidden className="size-4 shrink-0 text-brand" />
                </QuestionLink>
              ) : (
                <span className="flex flex-col">
                  <strong>{t('changes.general')}</strong>
                  <span className="wrap-anywhere whitespace-pre-line">{note.body}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {earlier.length > 0 ? (
        <CollapsibleSection isCollapsible className="overflow-hidden rounded-lg bg-card">
          <CollapsibleSectionTrigger look="bar">
            <span className="flex-1 text-small font-bold">
              {t('changes.earlier', { count: earlier.length })}
            </span>
          </CollapsibleSectionTrigger>
          <CollapsibleContent>
            <ul className="flex flex-col gap-2 px-3.5 py-3">
              {earlier.map((note) => {
                const place = placeOf(note.question_id);
                return (
                  <li key={note.id} className="border-l-3 border-border-strong pl-2.5 text-small">
                    <span className="block text-meta font-bold text-muted-foreground">
                      {t('changes.earlierHeading', {
                        place: place
                          ? t('changes.question', { number: place.question.number })
                          : t('changes.general'),
                        date: formatDate(note.created_at, { day: 'numeric', month: 'short' }),
                      })}
                    </span>
                    <span className="wrap-anywhere whitespace-pre-line">{note.body}</span>
                  </li>
                );
              })}
            </ul>
          </CollapsibleContent>
        </CollapsibleSection>
      ) : null}
    </section>
  );
}
