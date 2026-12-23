import { workspaceCategories, workspaceQuestions } from '@/test/msw/handlers/field-inspection';
import { groupQuestionsByCategory } from '@/lib/question-numbering';
import {
  GENERAL_NOTE_KEY,
  categoryFacts,
  hasUnreadableMedia,
  notesByRound,
  onlyQuestions,
  thumbUrl,
  toNotesPayload,
  withdrawnRound,
} from './inspection-review.utils';

const groups = groupQuestionsByCategory(workspaceCategories, workspaceQuestions);

const note = (id: string, round: number) => ({
  id,
  round,
  question_id: null,
  body: id,
  author_name: null,
  created_at: '2026-12-20T10:00:00.000Z',
});

describe('inspection review utils', () => {
  it('sends only the written notes, trimmed, with the general one apart', () => {
    expect(toNotesPayload({ [GENERAL_NOTE_KEY]: ' Tot ', q1: 'Poză ', q2: '  ' })).toEqual([
      { question_id: null, body: 'Tot' },
      { question_id: 'q1', body: 'Poză' },
    ]);
  });

  it('keeps the rounds apart, the newest first', () => {
    const rounds = notesByRound([note('a', 1), note('b', 2), note('c', 1)]);
    expect(rounds.map((item) => [item.round, item.notes.length])).toEqual([
      [2, 1],
      [1, 2],
    ]);
  });

  it('marks the last round as withdrawn only when nothing was sent after it', () => {
    const notes = [note('a', 1), note('b', 2)];
    const state = { review_status: 'submitted', resubmitted_at: null, notes } as const;
    expect(withdrawnRound(state)).toBe(2);
    expect(withdrawnRound({ ...state, resubmitted_at: '2026-12-19T10:00:00.000Z' })).toBe(2);
    expect(withdrawnRound({ ...state, resubmitted_at: '2026-12-21T10:00:00.000Z' })).toBeNull();
    expect(withdrawnRound({ ...state, review_status: 'changes_requested' })).toBeNull();
    expect(withdrawnRound({ ...state, notes: [] })).toBeNull();
  });

  it('keeps the question numbers when only some questions are shown', () => {
    const shown = onlyQuestions(groups, ['wq2']);
    expect(shown).toHaveLength(1);
    expect(shown[0]?.questions[0]?.number).toBe('02');
  });

  it('counts what needs attention in a category', () => {
    const [group] = groups;
    expect(
      group &&
        categoryFacts(
          group,
          [{ question_id: 'wq1', answer: 'problem', note: '' }],
          [
            { question_id: 'wq1', missing: 'photo' },
            { question_id: 'wq2', missing: 'answer' },
          ],
          ['wq2'],
        ),
    ).toEqual({ problems: 1, missing: 1, changed: 0 });
  });

  it('finds the files without a link and falls back to the full photo', () => {
    const media = [
      { id: 'm', question_id: 'q', kind: 'photo' as const, path: 'a.webp', created_at: '' },
    ];
    expect(hasUnreadableMedia(media, {})).toBe(true);
    expect(hasUnreadableMedia(media, { 'a.webp': 'full' })).toBe(false);
    expect(thumbUrl('a.webp', { 'a.webp': 'full' })).toBe('full');
    expect(thumbUrl('a.webp', { 'a.webp': 'full', 'a-thumb.webp': 'small' })).toBe('small');
  });
});
