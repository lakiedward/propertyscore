import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { Button } from '@/components/ui/button';

export function InspectionUnavailable() {
  const { t } = useTranslation('fieldInspection');

  return (
    <EmptyState
      title={t('unavailable.title')}
      description={t('unavailable.text')}
      action={
        <Button asChild>
          <Link to="/field" search={{ day: 'today' }}>
            {t('submitted.back')}
          </Link>
        </Button>
      }
    />
  );
}
