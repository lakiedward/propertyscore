import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { Button } from '@/components/ui/button';

const TITLE_KEY = {
  calendar: 'schedule.phone.calendarError.title',
  queue: 'schedule.phone.queueError.title',
  inspectors: 'schedule.loadError.inspectors',
} as const;

type ScheduleLoadErrorProps = {
  part: keyof typeof TITLE_KEY;
  onRetry: () => void;
};

export function ScheduleLoadError({ part, onRetry }: ScheduleLoadErrorProps) {
  const { t } = useTranslation(['inspections', 'common']);

  return (
    <div className="p-2.5">
      <EmptyState
        kind="error"
        plainBelow="lg"
        title={t(TITLE_KEY[part])}
        description={t('schedule.loadError.text')}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="touch-target"
            onClick={onRetry}
          >
            {t('common:actions.retry')}
          </Button>
        }
      />
    </div>
  );
}
