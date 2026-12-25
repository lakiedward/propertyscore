import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { formatDate, formatNumber } from '@/i18n/format';
import {
  CLOSED_TOAST_ID,
  fieldInspectionQueries,
  useResubmitInspection,
} from '../api/field-inspection.queries';
import { CONSENT_SECTION, type Workspace } from '../field-inspection.types';
import { isMarkedWithoutAccess } from '../no-access.utils';
import { groupQuestionsByCategory } from '@/lib/question-numbering';
import {
  answerOf,
  firstQuestionWith,
  isRequestReplaced,
  isWorkspaceEditable,
  splitReviewNotes,
} from '../field-inspection.utils';
import { AccessMark } from './access-mark';
import { CannotStart } from './cannot-start';
import { CategorySection } from './category-section';
import { ConsentStep } from './consent-step';
import { GoneState } from './gone-state';
import { ReviewRequest } from './review-request';
import { ScoreAside } from './score-aside';
import { SectionNav } from './section-nav';
import { SubmittedState } from './submitted-state';

const route = getRouteApi('/_authenticated/field/inspections/$inspectionId');

const MARK_REFRESH_MS = 60_000;

export function InspectionWorkspacePage() {
  const { inspectionId } = route.useParams();
  return <InspectionWorkspace key={inspectionId} inspectionId={inspectionId} />;
}

type InspectionWorkspaceProps = {
  inspectionId: string;
};

function InspectionWorkspace({ inspectionId }: InspectionWorkspaceProps) {
  const { t, i18n } = useTranslation('fieldInspection');
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { data: state } = useSuspenseQuery({
    ...fieldInspectionQueries.workspace(inspectionId),
    refetchInterval: (query) =>
      query.state.data?.inspection.access_reported_at ? MARK_REFRESH_MS : false,
  });
  const { data: content } = useSuspenseQuery(
    fieldInspectionQueries.content(state.formVersionId, state.consentVersionId),
  );
  const workspace: Workspace = { ...state, ...content };
  const { inspection, consent } = workspace;
  const isSigned = consent !== null;
  const { data: access } = useQuery(fieldInspectionQueries.access(inspectionId));
  const { data: unsavedAnswers } = useQuery(fieldInspectionQueries.unsavedAnswers(inspectionId));
  const { isGone } = access;
  const hasLostChanges =
    access.hasLostChanges ||
    Object.values(unsavedAnswers).some(
      (entry) => entry !== undefined && (entry.hasFailed || entry.isChangedElsewhere),
    );
  const progress = useQuery({
    ...fieldInspectionQueries.progress(inspectionId),
    enabled: isSigned,
  });
  const language = i18n.language;
  const groups = groupQuestionsByCategory(workspace.categories, workspace.questions);
  const isRequested = !isGone && inspection.review_status === 'changes_requested';
  const currentNotes = isGone ? [] : splitReviewNotes(workspace.reviewNotes, groups).current;
  const [seenRequestAt, setSeenRequestAt] = useState(
    isRequested ? inspection.changes_requested_at : null,
  );
  const [hasUnreadRequest, setHasUnreadRequest] = useState(false);
  const [isSendPressed, setIsSendPressed] = useState(false);
  const requestRef = useRef<HTMLElement>(null);
  const resubmit = useResubmitInspection(inspectionId);
  const isResubmitting = useRef(false);
  const isResubmitted =
    (resubmit.isPending || resubmit.data?.status === 'sent') &&
    resubmit.variables?.requestedAt === seenRequestAt;
  if (isRequested && seenRequestAt !== inspection.changes_requested_at) {
    setSeenRequestAt(inspection.changes_requested_at);
    setHasUnreadRequest(true);
  }
  const isWithdrawn = !isGone && !isRequested && seenRequestAt !== null && !isResubmitted;
  if ((isWithdrawn || isGone) && isSendPressed) {
    setIsSendPressed(false);
  }
  const withdrawnMessage = isWithdrawn ? t('withdrawn.text') : null;
  useEffect(() => {
    if (withdrawnMessage !== null) {
      toast.warning(withdrawnMessage, { id: CLOSED_TOAST_ID });
    }
  }, [withdrawnMessage]);
  const defaultSection = (
    firstQuestionWith(groups, (question) =>
      currentNotes.some((note) => note.question_id === question.id),
    ) ??
    firstQuestionWith(groups, (question) => !answerOf(workspace.answers, question.id)?.answer) ??
    groups[0]
  )?.category.key;
  const [openedSection] = useState(defaultSection);
  const [agreementVersionId, setAgreementVersionId] = useState(workspace.consentVersionId);
  if (workspace.consentVersionId !== null && workspace.consentVersionId !== agreementVersionId) {
    setAgreementVersionId(workspace.consentVersionId);
  }
  const wasSigned = useRef(isSigned);
  const openFirstSection = useEffectEvent(() => {
    void navigate({ search: { section: defaultSection } });
  });
  useEffect(() => {
    if (isSigned && !wasSigned.current) {
      openFirstSection();
    }
    wasSigned.current = isSigned;
  }, [isSigned]);
  const section = !isSigned ? CONSENT_SECTION : (search.section ?? openedSection ?? defaultSection);
  const groupIndex = groups.findIndex((group) => group.category.key === section);
  const group = groups[groupIndex];
  const isEditable = !isGone && isWorkspaceEditable(inspection);
  const isReadOnly = isSigned && !isGone && !isEditable;
  const facts = [
    t('workspace.area', { area: formatNumber(inspection.area_m2) }),
    inspection.floor !== null && inspection.building_floors !== null
      ? t('workspace.floor', { floor: inspection.floor, floors: inspection.building_floors })
      : null,
    inspection.year_built === null ? null : t('workspace.year', { year: inspection.year_built }),
    isGone
      ? null
      : t('workspace.contact', { name: inspection.access_name, phone: inspection.access_phone }),
  ].filter((fact): fact is string => fact !== null);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <span className="text-eyebrow font-bold text-muted-foreground uppercase">
          {inspection.address_text}
        </span>
        <h2 className="text-title-sm leading-tight font-extrabold">
          {t('workspace.title', { number: inspection.number })}
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-small text-muted-foreground">
          <span>{facts.join(' · ')}</span>
          {consent ? (
            <span className="font-extrabold text-success">
              {t('workspace.consentSigned', {
                time: formatDate(consent.signed_at, { hour: '2-digit', minute: '2-digit' }),
              })}
            </span>
          ) : null}
        </div>
      </header>
      {isRequested ? (
        <ReviewRequest
          ref={requestRef}
          inspectionId={inspectionId}
          requestedAt={inspection.changes_requested_at}
          notes={workspace.reviewNotes}
          groups={groups}
        />
      ) : null}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)_300px]">
        <div className="sticky top-0 z-10 -mx-4 border-b border-border-subtle bg-background px-4 py-2 md:-mx-8 md:px-8 xl:static xl:mx-0 xl:border-0 xl:bg-transparent xl:p-0">
          <SectionNav
            workspace={workspace}
            groups={groups}
            progress={progress.data}
            notes={currentNotes}
            current={section}
            language={language}
          />
        </div>
        <div className="@container min-w-0">
          {isGone ? (
            <GoneState inspectionId={inspectionId} hasLostChanges={hasLostChanges} />
          ) : null}
          {!isGone && !isSigned && isMarkedWithoutAccess(inspection) ? (
            <AccessMark inspection={inspection} />
          ) : null}
          {isReadOnly ? <SubmittedState inspection={inspection} isWithdrawn={isWithdrawn} /> : null}
          {section === CONSENT_SECTION || !group ? (
            <>
              <ConsentStep key={agreementVersionId} workspace={workspace} isGone={isGone} />
              {isSigned ? null : <CannotStart inspection={inspection} isGone={isGone} />}
            </>
          ) : (
            <CategorySection
              key={group.category.id}
              workspace={workspace}
              notes={currentNotes}
              group={group}
              previous={groups[groupIndex - 1]}
              next={groups[groupIndex + 1]}
              stats={progress.data?.categories.find(
                (item) => item.category_id === group.category.id,
              )}
              language={language}
              isEditable={isEditable}
            />
          )}
        </div>
        <ScoreAside
          workspace={workspace}
          groups={groups}
          progress={progress.data}
          isProgressLoading={progress.isLoading}
          hasProgressError={isSigned && progress.isError && !progress.data}
          onRetryProgress={() => {
            void progress.refetch();
          }}
          language={language}
          isGone={isGone}
          isSendPressed={isSendPressed}
          onSendPressedChange={setIsSendPressed}
          onShowRequest={
            isRequested && hasUnreadRequest
              ? () => {
                  setHasUnreadRequest(false);
                  setIsSendPressed(false);
                  requestRef.current?.focus({ preventScroll: true });
                  requestRef.current?.scrollIntoView();
                }
              : null
          }
          resubmit={{
            isPending: resubmit.isPending,
            error: resubmit.error,
            onReset: resubmit.reset,
            onConfirm: (seenScore, onHeld) => {
              if (isResubmitting.current) {
                return;
              }
              isResubmitting.current = true;
              setIsSendPressed(true);
              resubmit.mutate(
                { requestedAt: inspection.changes_requested_at, seenScore },
                {
                  onSuccess: (result) => {
                    if (result.status === 'sent') {
                      toast.success(t('resubmit.done'));
                    } else {
                      onHeld(result);
                    }
                  },
                  onSettled: (result, error) => {
                    isResubmitting.current = false;
                    if (!isRequestReplaced(result, error)) {
                      setIsSendPressed(false);
                    }
                  },
                },
              );
            },
          }}
        />
      </div>
    </div>
  );
}
