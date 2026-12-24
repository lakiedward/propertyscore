import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { isWithinRescheduleLimit } from '../slots.utils';

type LateVisitNoteProps = {
  startsAt: string | null;
};

export function LateVisitNote({ startsAt }: LateVisitNoteProps) {
  const { t } = useTranslation('inspections');
  const [now] = useState(() => new Date());

  if (startsAt === null || !isWithinRescheduleLimit(startsAt, now)) {
    return null;
  }

  return (
    <Alert tone="warning">
      <AlertDescription className="text-foreground">{t('booking.date.lateVisit')}</AlertDescription>
    </Alert>
  );
}
