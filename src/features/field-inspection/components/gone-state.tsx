import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CalendarDaysIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CLOSED_TOAST_ID, fieldInspectionQueries } from '../api/field-inspection.queries';
import { goneReason } from '../gone-text';

const REASON_RETRY_MS = 10_000;

type GoneStateProps = {
  inspectionId: string;
  hasLostChanges: boolean;
};

export function GoneState({ inspectionId, hasLostChanges }: GoneStateProps) {
  const { t } = useTranslation('fieldInspection');
  const ref = useRef<HTMLDivElement>(null);
  const outcome = useQuery({
    ...fieldInspectionQueries.outcome(inspectionId),
    refetchInterval: ({ state }) => (state.data === undefined ? REASON_RETRY_MS : false),
  });
  const reason = goneReason(outcome.data);
  const title = t(reason ? `gone.reason.${reason}` : 'gone.title');
  const text = t(hasLostChanges ? 'gone.lost' : 'gone.closed');

  const isAsked = outcome.isFetched;
  const notify = useEffectEvent(() => {
    toast.warning(title, { id: CLOSED_TOAST_ID, description: text });
  });
  useEffect(() => {
    if (isAsked) {
      notify();
    }
  }, [isAsked, text]);

  useEffect(() => {
    const focused = document.activeElement;
    if (focused === document.body || focused?.matches(':disabled')) {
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
      {reason === 'administrator' || reason === 'refused' ? (
        <p className="text-body-sm">{t(`gone.detail.${reason}`)}</p>
      ) : null}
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
