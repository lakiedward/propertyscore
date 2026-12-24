import { photoThumbPath } from '@/features/field-inspection';
import type { QuestionGroup } from '@/lib/question-numbering';
import type {
  NoteDrafts,
  ReviewAnswer,
  ReviewCategory,
  ReviewGap,
  ReviewMedia,
  ReviewNote,
  ReviewQuestion,
} from './inspection-review.types';

export const GENERAL_NOTE_KEY = 'general';

export type ReviewGroup = QuestionGroup<ReviewCategory, ReviewQuestion>;

export function toNotesPayload(drafts: NoteDrafts) {
  return Object.entries(drafts).flatMap(([key, text]) => {
    const body = (text ?? '').trim();
    if (body === '') {
      return [];
    }
    return [{ question_id: key === GENERAL_NOTE_KEY ? null : key, body }];
  });
}

export function notesByRound(notes: readonly ReviewNote[]) {
  const rounds = [...new Set(notes.map((note) => note.round))].toSorted((a, b) => b - a);
  return rounds.map((round) => ({ round, notes: notes.filter((note) => note.round === round) }));
}

export function onlyQuestions(
  groups: readonly ReviewGroup[],
  questionIds: readonly string[],
): ReviewGroup[] {
  return groups
    .map((group) => ({
      ...group,
      questions: group.questions.filter((question) => questionIds.includes(question.id)),
    }))
    .filter((group) => group.questions.length > 0);
}

export function categoryFacts(
  group: ReviewGroup,
  answers: readonly ReviewAnswer[],
  missing: readonly ReviewGap[],
  changedIds: readonly string[],
) {
  const ids = new Set(group.questions.map((question) => question.id));
  return {
    problems: answers.filter((item) => ids.has(item.question_id) && item.answer === 'problem')
      .length,
    missing: missing.filter((item) => ids.has(item.question_id)).length,
    changed: changedIds.filter((id) => ids.has(id)).length,
  };
}

export function hasUnreadableMedia(
  media: readonly ReviewMedia[],
  urls: Partial<Record<string, string>>,
): boolean {
  return media.some((item) => !urls[item.path]);
}

export function thumbUrl(path: string, urls: Partial<Record<string, string>>) {
  const thumb = photoThumbPath(path);
  return (thumb ? urls[thumb] : undefined) ?? urls[path];
}
