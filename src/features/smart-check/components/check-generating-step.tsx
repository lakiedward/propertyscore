import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from '@tanstack/react-router';
import { CircleAlertIcon, ClockIcon, LoaderCircleIcon, RotateCcwIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useErrorMessage } from '@/i18n/error-message';
import { cn } from '@/lib/utils';
import { smartCheckQueries, useCreateOnlineReport } from '../api/smart-check.queries';
import type { CheckOrder } from '../smart-check.schemas';

const MINUTE_MS = 60 * 1000;
const SLOW_AFTER_MS = 5 * MINUTE_MS;
const SPARSE_AFTER_MS = 15 * MINUTE_MS;
const STOP_POLLING_AFTER_MS = 30 * MINUTE_MS;
const SPARSE_REFRESH_MS = 30_000;

type WaitPhase = 'normal' | 'slow' | 'sparse' | 'stopped';

const PHASE_STARTS: readonly [WaitPhase, number][] = [
  ['slow', SLOW_AFTER_MS],
  ['sparse', SPARSE_AFTER_MS],
  ['stopped', STOP_POLLING_AFTER_MS],
];

const REFRESH_BY_PHASE: Record<WaitPhase, number | false | undefined> = {
  normal: undefined,
  slow: undefined,
  sparse: SPARSE_REFRESH_MS,
  stopped: false,
};

function useWaitPhase(): WaitPhase {
  const [phase, setPhase] = useState<WaitPhase>('normal');

  useEffect(() => {
    const timers = PHASE_STARTS.map(([next, afterMs]) =>
      window.setTimeout(() => {
        setPhase(next);
      }, afterMs),
    );
    return () => {
      timers.forEach((timer) => {
        window.clearTimeout(timer);
      });
    };
  }, []);

  return phase;
}

type CheckGeneratingStepProps = {
  reportId: string;
  order: CheckOrder;
  onCreated: (reportId: string) => void;
};

export function CheckGeneratingStep({ reportId, order, onCreated }: CheckGeneratingStepProps) {
  const { t } = useTranslation('smartCheck');
  const errorMessage = useErrorMessage();
  const waitPhase = useWaitPhase();
  const report = useQuery(smartCheckQueries.report(reportId, REFRESH_BY_PHASE[waitPhase]));
  const retry = useCreateOnlineReport();
  const status = report.data?.status;
  const { refetch } = report;
  const isStopped = waitPhase === 'stopped';

  useEffect(() => {
    if (isStopped) void refetch();
  }, [isStopped, refetch]);

  if (status === 'ready') {
    return <Navigate to="/check/result/$reportId" params={{ reportId }} replace />;
  }

  const isFailed = status === 'failed';

  return (
    <div className="flex flex-col">
      <section
        aria-labelledby="check-done-title"
        aria-live="polite"
        className="flex flex-col items-center gap-4 rounded-lg border border-card bg-card px-6 py-10 text-center shadow-card-soft"
      >
        <span
          aria-hidden
          className={cn(
            'grid size-16 place-items-center rounded-full',
            isFailed ? 'bg-error-surface text-destructive' : 'bg-info-surface text-info',
          )}
        >
          {isFailed ? (
            <CircleAlertIcon className="size-8" />
          ) : isStopped ? (
            <ClockIcon className="size-8" />
          ) : (
            <LoaderCircleIcon className="size-8 animate-spin" />
          )}
        </span>
        <h2 id="check-done-title" className="text-h3 font-extrabold">
          {isFailed ? t('check.done.failedTitle') : t('check.done.title')}
        </h2>
        <p className="max-w-copy text-body text-muted-foreground">
          {isFailed
            ? t('check.done.failedDescription')
            : isStopped
              ? t('check.done.stoppedDescription', { address: order.address })
              : t('check.done.description', { address: order.address })}
        </p>
        {status === 'queued' && waitPhase === 'normal' ? (
          <p className="text-small text-ink-soft">{t('check.done.queued')}</p>
        ) : null}
        {!isFailed && waitPhase !== 'normal' ? (
          <p className="text-small text-ink-soft">
            {isStopped ? t('check.done.stopped') : t('check.done.slow')}
          </p>
        ) : null}
        {report.isError && !report.data && !isStopped ? (
          <p className="text-small text-destructive">{t('check.done.loadError')}</p>
        ) : null}
        {retry.isError ? (
          <Alert tone="error" className="text-left">
            <CircleAlertIcon aria-hidden />
            <AlertDescription>{errorMessage(retry.error)}</AlertDescription>
          </Alert>
        ) : null}
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          {isFailed ? (
            <Button
              type="button"
              size="lg"
              variant="info"
              disabled={retry.isPending}
              aria-busy={retry.isPending}
              onClick={() => {
                retry.mutate(order, { onSuccess: onCreated });
              }}
            >
              <RotateCcwIcon aria-hidden />
              {t('check.done.retry')}
            </Button>
          ) : null}
          <Button asChild variant="outlineInfo" size="lg">
            <Link to="/account/reports">{t('check.done.myReports')}</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
