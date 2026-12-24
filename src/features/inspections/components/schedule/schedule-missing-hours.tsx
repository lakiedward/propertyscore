import { Link } from '@tanstack/react-router';
import { CalendarXIcon, ChevronRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { AdminInspector } from '../../inspection.types';

const MAX_NAMES = 3;

type ScheduleMissingHoursProps = {
  inspectors: readonly AdminInspector[];
};

export function ScheduleMissingHours({ inspectors }: ScheduleMissingHoursProps) {
  const { t } = useTranslation('inspections');
  const count = inspectors.length;
  if (count === 0) {
    return null;
  }

  return (
    <Alert tone="warning" role="status">
      <CalendarXIcon aria-hidden />
      <AlertTitle>{t('schedule.missingHours.title', { count })}</AlertTitle>
      <AlertDescription className="min-w-0">
        {t('schedule.missingHours.text', { count })}
        <span className="mt-2 flex flex-wrap items-center gap-2">
          {inspectors.slice(0, MAX_NAMES).map((inspector) => {
            const name = inspector.full_name ?? inspector.city_name;
            return (
              <Button
                key={inspector.user_id}
                asChild
                variant="outline"
                size="sm"
                className="touch-target max-w-full shrink"
              >
                <Link
                  from="/admin/appointments"
                  to="/admin/appointments"
                  search={(previous) => ({
                    ...previous,
                    tab: 'availability' as const,
                    inspector: inspector.user_id,
                    sheet: undefined,
                    mode: undefined,
                    pick: undefined,
                  })}
                  aria-label={t('schedule.missingHours.open', { name })}
                  className="no-underline!"
                >
                  <span className="truncate">{name}</span>
                  <ChevronRightIcon aria-hidden />
                </Link>
              </Button>
            );
          })}
          {count > MAX_NAMES ? (
            <span>{t('schedule.missingHours.more', { count: count - MAX_NAMES })}</span>
          ) : null}
        </span>
      </AlertDescription>
    </Alert>
  );
}
