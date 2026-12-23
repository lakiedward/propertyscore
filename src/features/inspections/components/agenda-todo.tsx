import { Link } from '@tanstack/react-router';
import { ArrowRightIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate, formatRelative } from '@/i18n/format';
import type { AgendaInspection } from '../inspection.types';

type AgendaTodoProps = {
  inspections: readonly AgendaInspection[];
};

export function AgendaTodo({ inspections }: AgendaTodoProps) {
  const { t } = useTranslation('inspections');
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2.5">
      <h2 id={titleId} className="text-title-2xs leading-tight font-bold">
        {t('agenda.todo.title', { count: inspections.length })}
      </h2>
      <ul className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-warning-border bg-card shadow-card-soft">
        {inspections.map((inspection) => {
          const isRequested = inspection.review_status === 'changes_requested';
          return (
            <li key={inspection.id}>
              <Link
                to="/field/inspections/$inspectionId"
                params={{ inspectionId: inspection.id }}
                search={{}}
                className="flex items-center gap-3 px-3.5 py-2.5 outline-none hover:bg-background focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset md:px-4.5"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <strong className="truncate text-small font-bold">
                    {t('agenda.todo.name', {
                      number: inspection.number,
                      address: inspection.address_text,
                    })}
                  </strong>
                  <span className="text-small font-bold text-warning">
                    {isRequested
                      ? t('agenda.todo.requested', {
                          when: formatRelative(
                            inspection.changes_requested_at ?? inspection.starts_at,
                            undefined,
                            'short',
                          ),
                        })
                      : t('agenda.todo.started', {
                          date: formatDate(inspection.starts_at, {
                            day: 'numeric',
                            month: 'short',
                          }),
                          answered: inspection.answered_count,
                          total: inspection.question_count,
                        })}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-small font-bold text-brand">
                  {t(isRequested ? 'agenda.todo.complete' : 'agenda.continue')}
                  <ArrowRightIcon aria-hidden className="size-4" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
