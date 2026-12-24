import { Link } from '@tanstack/react-router';
import { CalendarDaysIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CLOSED_TOAST_ID } from '../api/field-inspection.queries';

type GoneStateProps = {
  hasLostChanges: boolean;
};

export function GoneState({ hasLostChanges }: GoneStateProps) {
  const { t } = useTranslation('fieldInspection');
  const ref = useRef<HTMLDivElement>(null);
  const title = t('gone.title');
  const text = t(hasLostChanges ? 'gone.lost' : 'gone.closed');

  useEffect(() => {
    toast.warning(title, { id: CLOSED_TOAST_ID, description: text });
  }, [title, text]);

  useEffect(() => {
    if (document.activeElement === document.body) {
      ref.current?.focus();
    }
  }, []);

  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="mb-4 flex scroll-mt-20 flex-col items-start gap-2 rounded-xl bg-warning-surface p-4.5 outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <strong className="text-title-2xs font-extrabold text-warning">{title}</strong>
      <p className="text-body-sm">{text}</p>
      <Button asChild variant="outline">
        <Link to="/field" search={{ day: 'today' }}>
          <CalendarDaysIcon aria-hidden />
          {t('submitted.back')}
        </Link>
      </Button>
    </div>
  );
}
