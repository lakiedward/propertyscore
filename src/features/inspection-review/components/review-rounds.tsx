import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/i18n/format';
import type { ReviewNote } from '../inspection-review.types';
import { notesByRound } from '../inspection-review.utils';

type ReviewRoundsProps = {
  notes: readonly ReviewNote[];
  numbers: ReadonlyMap<string, string>;
  withdrawnRound: number | null;
};

export function ReviewRounds({ notes, numbers, withdrawnRound }: ReviewRoundsProps) {
  const { t } = useTranslation('inspectionReview');

  return (
    <ol className="flex flex-col gap-3 px-3.5 py-3 md:px-4.5">
      {notesByRound(notes).map(({ round, notes: roundNotes }) => {
        const [first] = roundNotes;
        return (
          <li key={round} className="flex flex-col gap-1.5">
            <span className="text-small font-bold">
              {t(round === withdrawnRound ? 'rounds.withdrawn' : 'rounds.heading', {
                round,
                date: first ? formatDateTime(first.created_at) : '',
              })}
            </span>
            <ul className="flex flex-col gap-1.5">
              {roundNotes.map((note) => (
                <li key={note.id} className="border-l-3 border-border-strong pl-2.5 text-small">
                  <span className="block text-meta font-bold text-muted-foreground">
                    {note.question_id
                      ? t('rounds.question', { number: numbers.get(note.question_id) ?? '' })
                      : t('rounds.general')}
                  </span>
                  <span className="wrap-anywhere whitespace-pre-line">{note.body}</span>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
