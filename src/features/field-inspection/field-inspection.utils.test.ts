import { changeLocale } from '@/i18n/i18n';
import { groupQuestionsByCategory } from '@/lib/question-numbering';
import { workspaceCategories, workspaceQuestions } from '@/test/msw/handlers/field-inspection';
import {
  formatInspectionScore,
  isMediaMissing,
  missingPublication,
  scoreTone,
  splitReviewNotes,
} from './field-inspection.utils';
import type { WorkspaceMedia, WorkspaceQuestion } from './field-inspection.types';

const question = (
  id: string,
  categoryId: string,
  position: number,
  requiredMedia: WorkspaceQuestion['required_media'] = 'none',
): WorkspaceQuestion => ({
  id,
  key: id,
  category_id: categoryId,
  position,
  text_ro: id,
  text_en: id,
  required_media: requiredMedia,
});

describe('field inspection utils', () => {
  it('names what is not published yet', () => {
    expect(missingPublication({ formVersionId: null, consentVersionId: null })).toBe('both');
    expect(missingPublication({ formVersionId: null, consentVersionId: 'c' })).toBe('form');
    expect(missingPublication({ formVersionId: 'f', consentVersionId: null })).toBe('agreement');
    expect(missingPublication({ formVersionId: 'f', consentVersionId: 'c' })).toBeNull();
  });

  it('asks for the required media unless the answer is N/A', () => {
    const photo = question('q', 'a', 0, 'photo');
    const media: WorkspaceMedia[] = [
      { id: 'm', question_id: 'q', kind: 'video', path: 'p', created_at: '2026-11-24T08:00:00Z' },
    ];
    expect(isMediaMissing(photo, 'good', media)).toBe(true);
    expect(isMediaMissing(photo, 'not_applicable', media)).toBe(false);
    expect(isMediaMissing(question('n', 'a', 0), 'problem', [])).toBe(false);
  });

  it('takes the latest round as current, the general note first, then the form order', () => {
    const groups = groupQuestionsByCategory(workspaceCategories, workspaceQuestions);
    const note = (id: string, round: number, questionId: string | null) => ({
      id,
      round,
      question_id: questionId,
      body: id,
      created_at: '2026-11-25T08:00:00Z',
    });
    const { current, earlier } = splitReviewNotes(
      [
        note('second', 2, 'wq2'),
        note('oldFirst', 1, 'wq1'),
        note('first', 2, 'wq1'),
        note('oldGeneral', 1, null),
        note('general', 2, null),
      ],
      groups,
    );
    expect(current.map((item) => item.id)).toEqual(['general', 'first', 'second']);
    expect(earlier.map((item) => item.id)).toEqual(['oldGeneral', 'oldFirst']);
  });

  it('colours a score by band', () => {
    expect(scoreTone(8.4)).toBe('text-success');
    expect(scoreTone(6.5)).toBe('text-warning');
    expect(scoreTone(3)).toBe('text-destructive');
    expect(scoreTone(null)).toBe('text-muted-foreground');
  });

  it('formats a score with one decimal in the current language', async () => {
    expect(formatInspectionScore(8)).toBe('8,0');
    expect(formatInspectionScore(6.54)).toBe('6,5');
    await changeLocale('en');
    expect(formatInspectionScore(8)).toBe('8.0');
    await changeLocale('ro');
  });
});
