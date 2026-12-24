import { isAppError } from '@/lib/errors';
import { formatNumber } from '@/i18n/format';
import type {
  NumberedQuestion as NumberedQuestionOf,
  QuestionGroup,
} from '@/lib/question-numbering';
import type {
  InspectionAnswer,
  WorkspaceAnswer,
  WorkspaceCategory,
  WorkspaceInspection,
  WorkspaceMedia,
  WorkspaceQuestion,
  WorkspaceReviewNote,
  WorkspaceState,
  SendResult,
} from './field-inspection.types';

export type NumberedQuestion = NumberedQuestionOf<WorkspaceQuestion>;

export type CategoryGroup = QuestionGroup<WorkspaceCategory, WorkspaceQuestion>;

export function answerOf(answers: readonly WorkspaceAnswer[], questionId: string) {
  return answers.find((answer) => answer.question_id === questionId);
}

export function mediaOf(media: readonly WorkspaceMedia[], questionId: string) {
  return media.filter((item) => item.question_id === questionId);
}

export function isMediaMissing(
  question: WorkspaceQuestion,
  answer: InspectionAnswer | null | undefined,
  media: readonly WorkspaceMedia[],
): boolean {
  if (question.required_media === 'none' || answer === 'not_applicable') {
    return false;
  }
  return !media.some(
    (item) => item.question_id === question.id && item.kind === question.required_media,
  );
}

export function missingPublication({
  formVersionId,
  consentVersionId,
}: Pick<WorkspaceState, 'formVersionId' | 'consentVersionId'>) {
  if (formVersionId === null && consentVersionId === null) {
    return 'both';
  }
  if (formVersionId === null) {
    return 'form';
  }
  return consentVersionId === null ? 'agreement' : null;
}

export function firstQuestionWith(
  groups: readonly CategoryGroup[],
  isPending: (question: NumberedQuestion) => boolean,
): { category: WorkspaceCategory; question: NumberedQuestion } | undefined {
  for (const { category, questions } of groups) {
    const question = questions.find(isPending);
    if (question) {
      return { category, question };
    }
  }
  return undefined;
}

export function questionAnchor(questionId: string): string {
  return `question-${questionId}`;
}

export function isWorkspaceEditable({
  status,
  review_status,
}: Pick<WorkspaceInspection, 'status' | 'review_status'>): boolean {
  return status === 'in_progress' || review_status === 'changes_requested';
}

export function splitReviewNotes(
  notes: readonly WorkspaceReviewNote[],
  groups: readonly CategoryGroup[],
) {
  const questionIds = groups.flatMap(({ questions }) => questions.map((question) => question.id));
  const placeOf = ({ question_id: questionId }: WorkspaceReviewNote) =>
    questionId === null ? -1 : questionIds.indexOf(questionId);
  const ordered = notes.toSorted((a, b) => b.round - a.round || placeOf(a) - placeOf(b));
  const currentRound = ordered[0]?.round;
  return {
    current: ordered.filter((note) => note.round === currentRound),
    earlier: ordered.filter((note) => note.round !== currentRound),
  };
}

export function scoreTone(score: number | null | undefined) {
  if (score === null || score === undefined) {
    return 'text-muted-foreground';
  }
  if (score >= 8) {
    return 'text-success';
  }
  return score >= 5 ? 'text-warning' : 'text-destructive';
}

const ONE_DECIMAL = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;

export function formatInspectionScore(score: number): string {
  return formatNumber(score, ONE_DECIMAL);
}

export function isSameShownScore(a: number | null, b: number | null): boolean {
  return a === null || b === null ? a === b : formatInspectionScore(a) === formatInspectionScore(b);
}

export function isRequestReplaced(result: SendResult | undefined, error: unknown) {
  return (
    result?.status === 'requestChanged' ||
    (isAppError(error) && error.reason === 'review_request_changed')
  );
}
