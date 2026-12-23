import { Link } from '@tanstack/react-router';
import { CalendarDaysIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/i18n/format';
import { cn } from '@/lib/utils';
import type { WorkspaceInspection } from '../field-inspection.types';
import { formatInspectionScore } from '../field-inspection.utils';

type SubmittedStateProps = {
  inspection: WorkspaceInspection;
  isWithdrawn: boolean;
};

export function SubmittedState({ inspection, isWithdrawn }: SubmittedStateProps) {
  const { t } = useTranslation('fieldInspection');
  const { submitted_at: submittedAt, approved_at: approvedAt, score } = inspection;
  const wasReturned = inspection.changes_requested_at !== null;

  return (
    <div
      role="status"
      className={cn(
        'mb-4 flex flex-col items-start gap-2 rounded-xl p-4.5',
        isWithdrawn ? 'bg-warning-surface' : 'bg-success-surface',
      )}
    >
      <strong
        className={cn(
          'text-title-2xs font-extrabold',
          isWithdrawn ? 'text-warning' : 'text-success',
        )}
      >
        {isWithdrawn
          ? t('withdrawn.title')
          : approvedAt
            ? t('submitted.approved', { date: formatDateTime(approvedAt) })
            : submittedAt && !wasReturned
              ? t('submitted.title', { date: formatDateTime(submittedAt) })
              : t('submitted.titleNoDate')}
      </strong>
      <p className="text-body-sm">
        {isWithdrawn
          ? t('withdrawn.text')
          : t(approvedAt ? 'submitted.approvedText' : 'submitted.text')}
      </p>
      {score === null ? null : (
        <p className="text-body-sm font-bold">
          {t('submitted.score', { score: formatInspectionScore(score) })}
        </p>
      )}
      <Button asChild variant="outline">
        <Link to="/field" search={{ day: 'today' }}>
          <CalendarDaysIcon aria-hidden />
          {t('submitted.back')}
        </Link>
      </Button>
    </div>
  );
}
