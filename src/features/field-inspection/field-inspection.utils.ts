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

export function splitReviewNotes(notes: readonly WorkspaceReviewNote[]) {
  const currentRound = Math.max(0, ...notes.map((note) => note.round));
  return {
    current: notes.filter((note) => note.round === currentRound),
    earlier: notes.filter((note) => note.round !== currentRound),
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
