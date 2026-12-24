import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { Button } from '@/components/ui/button';

export function InspectionReportUnavailable() {
  const { t } = useTranslation('inspectionReport');

  return (
    <EmptyState
      title={t('unavailable.title')}
      description={t('unavailable.text')}
      action={
        <Button asChild size="md" className="touch-target">
          <Link to="/account/appointments">{t('unavailable.action')}</Link>
        </Button>
      }
    />
  );
}
