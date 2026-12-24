import { DoorOpenIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useErrorMessage } from '@/i18n/error-message';
import { bucharestDay } from '@/lib/bucharest-time';
import { useWithdrawNoAccess } from '../api/no-access.queries';
import type { WorkspaceInspection } from '../field-inspection.types';
import { useNow } from '../hooks/use-now';
import { meansVisitNotHeld, timeText } from '../no-access.utils';
import { isNoAccessReason } from '../no-access.types';

const DAY_TICK_MS = 30_000;

type AccessMarkProps = {
  inspection: WorkspaceInspection;
};

export function AccessMark({ inspection }: AccessMarkProps) {
  const { t } = useTranslation('fieldInspection');
  const errorMessage = useErrorMessage();
  const ref = useRef<HTMLDivElement>(null);
  const now = useNow(DAY_TICK_MS);
  const [failure, setFailure] = useState<string | null>(null);
  const withdraw = useWithdrawNoAccess(inspection);
  const { access_reason: reason, access_reported_at: reportedAt } = inspection;
  const canWithdraw = bucharestDay(now) === bucharestDay(new Date(inspection.starts_at));

  useEffect(() => {
    const focused = document.activeElement;
    if (
      focused === document.body ||
      focused?.matches(':disabled') ||
      focused?.closest('[role=alertdialog]')
    ) {
      ref.current?.focus();
    }
  }, []);

  const handleWithdraw = async () => {
    setFailure(null);
    const outcome = await withdraw.mutateAsync();
    switch (outcome.kind) {
      case 'withdrawn':
        toast.success(t('mark.withdrawn'));
        return;
      case 'started':
        toast.error(t('refuse.started'));
        return;
      case 'notSent':
        setFailure(t('mark.notSent'));
        return;
      case 'unknown':
        setFailure(t('noAccess.unknown'));
        return;
      case 'rejected':
        setFailure(errorMessage(outcome.error));
        return;
      case 'moved':
      case 'unavailable':
        return;
    }
  };

  return (
    <div
      ref={ref}
      role="group"
      aria-label={t('mark.label')}
      tabIndex={-1}
      className="mb-4 flex scroll-mt-20 flex-col items-start gap-2 rounded-xl bg-warning-surface p-4.5 outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <strong className="text-title-2xs font-extrabold text-warning">
        {t(meansVisitNotHeld(reason) ? 'mark.notHeld' : 'mark.noAccess')}
      </strong>
      {reportedAt === null ? null : (
        <p className="text-body-sm">
          {[
            isNoAccessReason(reason) ? t(`noAccess.reason.${reason}`) : null,
            t('mark.sentAt', { time: timeText(reportedAt) }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {failure === null ? null : (
        <p role="alert" className="text-body-sm font-semibold text-destructive">
          {failure}
        </p>
      )}
      {canWithdraw ? (
        <Button
          type="button"
          variant="outline"
          loading={withdraw.isPending}
          onClick={() => {
            void handleWithdraw();
          }}
        >
          <DoorOpenIcon aria-hidden />
          {t('mark.withdraw')}
        </Button>
      ) : null}
    </div>
  );
}
