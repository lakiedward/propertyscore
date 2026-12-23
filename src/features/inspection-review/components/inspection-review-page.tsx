import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Link, getRouteApi } from '@tanstack/react-router';
import {
  ArrowLeftIcon,
  CircleCheckIcon,
  FileSignatureIcon,
  MessagesSquareIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StatusPill } from '@/components/feedback/status-pill';
import { CollapsibleSection } from '@/components/layout/collapsible-section';
import { CollapsibleSectionTrigger } from '@/components/layout/collapsible-section-trigger';
import { FilterChip } from '@/components/property/filter-chip';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CollapsibleContent } from '@/components/ui/collapsible';
import { fieldInspectionQueries } from '@/features/field-inspection';
import { BELOW_LG_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { formatDateTime } from '@/i18n/format';
import { groupQuestionsByCategory } from '@/lib/question-numbering';
import { inspectionReviewQueries } from '../api/inspection-review.queries';
import { useNoteDrafts } from '../hooks/use-note-drafts';
import {
  GENERAL_NOTE_KEY,
  categoryFacts,
  hasUnreadableMedia,
  onlyQuestions,
  toNotesPayload,
  withdrawnRound,
} from '../inspection-review.utils';
import { ReviewActions, type ApproveBlock } from './review-actions';
import { ReviewAgreement } from './review-agreement';
import { ReviewCategory } from './review-category';
import { ReviewQuestion } from './review-question';
import { ReviewRounds } from './review-rounds';
import { ReviewSummary } from './review-summary';

const route = getRouteApi('/_authenticated/admin/inspections/$inspectionId');

const SECTION_CLASS =
  'overflow-hidden rounded-lg border border-card bg-card shadow-card-soft' as const;

const UNDO_TOAST = {
  duration: 10_000,
  className: 'max-lg:mb-[calc(6rem+env(safe-area-inset-bottom))]',
  classNames: { actionButton: 'touch-target' },
} as const;

const NO_URLS: Partial<Record<string, string>> = {};

const STATUS_TONES = {
  submitted: 'warning',
  changes_requested: 'info',
  approved: 'success',
} as const;

export function InspectionReviewPage() {
  const { t } = useTranslation('inspectionReview');
  const { inspectionId } = route.useParams();
  const search = route.useSearch();
  const { user } = route.useRouteContext();
  const isNarrow = useMediaQuery(BELOW_LG_QUERY);
  const { data } = useSuspenseQuery(inspectionReviewQueries.detail(inspectionId));
  const { review, answers, media, consent } = data;
  const paths = media.map((item) => item.path);
  const files = useQuery({
    ...fieldInspectionQueries.photoUrls(paths),
    enabled: paths.length > 0,
  });
  const { drafts, setDraft, removeDraft, restoreDraft, clearDrafts } = useNoteDrafts(
    user.id,
    inspectionId,
  );
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const [isOnlyChanged, setIsOnlyChanged] = useState(false);
  const [failedPaths, setFailedPaths] = useState<ReadonlySet<string>>(new Set());

  const urls = files.data ?? NO_URLS;
  const isEditable = review.review_status === 'submitted';
  const groups = groupQuestionsByCategory(data.categories, data.questions);
  const numbers = new Map(
    groups.flatMap((group) =>
      group.questions.map((question) => [question.id, question.number] as const),
    ),
  );
  const changedIds = review.changed_question_ids;
  const isFiltered = isOnlyChanged && changedIds.length > 0;
  const shownGroups = isFiltered ? onlyQuestions(groups, changedIds) : groups;
  const unsentNotes = isEditable ? [] : toNotesPayload(drafts);
  const areFilesLoading = paths.length > 0 && (files.isPending || files.isPlaceholderData);
  const haveFilesFailed =
    failedPaths.size > 0 ||
    files.isLoadingError ||
    (!areFilesLoading && hasUnreadableMedia(media, urls));
  const approveBlock: ApproveBlock | null =
    review.missing.length > 0
      ? 'missing'
      : areFilesLoading
        ? 'mediaLoading'
        : haveFilesFailed
          ? 'mediaFailed'
          : null;

  const summary = <ReviewSummary review={review} isCollapsible={isNarrow} />;
  const actions = (
    <ReviewActions
      key={review.review_version}
      review={review}
      drafts={drafts}
      numbers={numbers}
      approveBlock={approveBlock}
      onRetryMedia={() => {
        setFailedPaths(new Set());
        void files.refetch();
      }}
      onDraftChange={setDraft}
      onNotesSent={clearDrafts}
    />
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-col gap-3">
        <header className="flex flex-col gap-1">
          <Link
            to="/admin/inspections"
            search={{ tab: search.tab ?? review.review_status }}
            className="touch-target inline-flex items-center gap-1.5 self-start text-small font-bold text-brand focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ArrowLeftIcon aria-hidden className="size-4" />
            {t('detail.back')}
          </Link>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-title-xs leading-tight font-extrabold">
              {t('detail.title', { number: review.number })}
            </h2>
            <StatusPill
              shape="tag"
              tone={STATUS_TONES[review.review_status]}
              label={
                review.review_status === 'submitted' && review.resubmitted_at
                  ? t('resubmitted')
                  : t(`status.${review.review_status}`)
              }
            />
          </div>
          <p className="text-small text-muted-foreground">
            {t('detail.address', {
              address: review.property.address_text,
              city: review.property.city_name,
            })}
          </p>
        </header>
        {review.review_status === 'approved' && review.approved_at ? (
          <Alert tone="success">
            <CircleCheckIcon aria-hidden />
            <AlertTitle className="font-bold">
              {review.approved_by_name
                ? t('detail.approvedBy', {
                    date: formatDateTime(review.approved_at),
                    name: review.approved_by_name,
                  })
                : t('detail.approvedAt', { date: formatDateTime(review.approved_at) })}
            </AlertTitle>
          </Alert>
        ) : null}
        {isNarrow ? summary : null}
        {unsentNotes.length > 0 ? (
          <Alert tone="warning">
            <AlertTitle className="font-bold">{t('unsent.title')}</AlertTitle>
            <AlertDescription className="text-foreground">
              <ul className="flex flex-col gap-1.5">
                {unsentNotes.map((note) => {
                  const number = note.question_id ? numbers.get(note.question_id) : undefined;
                  return (
                    <li
                      key={note.question_id ?? GENERAL_NOTE_KEY}
                      className="wrap-anywhere whitespace-pre-line"
                    >
                      <strong className="block text-meta">
                        {number ? t('rounds.question', { number }) : t('rounds.general')}
                      </strong>
                      {note.body}
                    </li>
                  );
                })}
              </ul>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="touch-target mt-2"
                onClick={clearDrafts}
              >
                {t('unsent.discard')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {review.notes.length > 0 ? (
          <CollapsibleSection isCollapsible defaultOpen={!isNarrow} className={SECTION_CLASS}>
            <h3>
              <CollapsibleSectionTrigger look="bar">
                <MessagesSquareIcon aria-hidden className="size-4.5 shrink-0 text-brand" />
                <span className="flex-1 text-small font-bold">{t('rounds.title')}</span>
              </CollapsibleSectionTrigger>
            </h3>
            <CollapsibleContent>
              <ReviewRounds
                notes={review.notes}
                numbers={numbers}
                withdrawnRound={withdrawnRound(review)}
              />
            </CollapsibleContent>
          </CollapsibleSection>
        ) : null}
        {changedIds.length > 0 ? (
          <FilterChip
            label={t('detail.onlyChanged')}
            count={changedIds.length}
            isSelected={isFiltered}
            onSelectedChange={(isSelected) => {
              setIsOnlyChanged(isSelected);
              setOpenIds(
                new Set(
                  isSelected
                    ? onlyQuestions(groups, changedIds).map((group) => group.category.id)
                    : [],
                ),
              );
            }}
            className="self-start"
          />
        ) : null}
        <div className="flex flex-col gap-2.5">
          {shownGroups.map((group) => {
            const facts = categoryFacts(group, answers, review.missing, changedIds);
            return (
              <ReviewCategory
                key={group.category.id}
                group={group}
                score={
                  review.categories.find((item) => item.category_id === group.category.id)?.score ??
                  null
                }
                problems={facts.problems}
                missing={facts.missing}
                changed={facts.changed}
                isOpen={openIds.has(group.category.id)}
                onOpenChange={(isOpen) => {
                  setOpenIds((current) => {
                    const next = new Set(current);
                    if (isOpen) {
                      next.add(group.category.id);
                    } else {
                      next.delete(group.category.id);
                    }
                    return next;
                  });
                }}
              >
                {group.questions.map((question) => (
                  <ReviewQuestion
                    key={question.id}
                    question={question}
                    answer={answers.find((item) => item.question_id === question.id)}
                    media={media.filter((item) => item.question_id === question.id)}
                    urls={urls}
                    missing={review.missing.filter((item) => item.question_id === question.id)}
                    notes={review.notes.filter((item) => item.question_id === question.id)}
                    isChanged={changedIds.includes(question.id)}
                    isEditable={isEditable}
                    draft={drafts[question.id]}
                    onDraftChange={(text) => {
                      setDraft(question.id, text);
                    }}
                    onDraftRemove={() => {
                      const text = drafts[question.id] ?? '';
                      removeDraft(question.id);
                      if (text.trim()) {
                        toast(t('question.noteRemoved', { number: question.number }), {
                          ...UNDO_TOAST,
                          action: {
                            label: t('question.undoRemove'),
                            onClick: () => {
                              restoreDraft(question.id, text);
                            },
                          },
                        });
                      }
                    }}
                    onPhotoFailed={(path) => {
                      setFailedPaths((current) => new Set(current).add(path));
                    }}
                  />
                ))}
              </ReviewCategory>
            );
          })}
        </div>
        {consent ? (
          <CollapsibleSection isCollapsible className={SECTION_CLASS}>
            <h3>
              <CollapsibleSectionTrigger look="bar">
                <FileSignatureIcon aria-hidden className="size-4.5 shrink-0 text-brand" />
                <span className="flex-1 text-small font-bold">{t('agreement.title')}</span>
              </CollapsibleSectionTrigger>
            </h3>
            <CollapsibleContent>
              <ReviewAgreement inspectionId={inspectionId} consent={consent} />
            </CollapsibleContent>
          </CollapsibleSection>
        ) : null}
      </div>
      {isNarrow ? (
        review.review_status === 'approved' ? null : (
          <div className="sticky bottom-0 z-10 -mx-4 -mb-10 border-t border-border bg-card px-4 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] shadow-md md:-mx-6 md:-mb-6 md:px-6">
            {actions}
          </div>
        )
      ) : (
        <aside
          aria-label={t('detail.decision')}
          className="sticky top-[calc(var(--header-height)+16px)] flex flex-col gap-4"
        >
          {summary}
          {actions}
        </aside>
      )}
    </div>
  );
}
