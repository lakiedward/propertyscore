import { Link } from '@tanstack/react-router';
import { CircleAlertIcon, ExternalLinkIcon, RotateCcwIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useErrorMessage } from '@/i18n/error-message';
import { formatDate } from '@/i18n/format';
import { useRetryAdminReport } from '../api/smart-check-admin.queries';
import { MAX_GENERATION_ATTEMPTS, type AdminReport } from '../smart-check-admin.types';
import { AdminReportStatus } from './admin-report-status';

const DATE_TIME_FORMAT = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
} as const;

type AdminReportSheetProps = {
  report: AdminReport;
  onClose: () => void;
  onRetried: (report: AdminReport) => void;
};

function dateOrDash(value: string | null) {
  return value === null ? '—' : formatDate(value, DATE_TIME_FORMAT);
}

export function AdminReportSheet({ report, onClose, onRetried }: AdminReportSheetProps) {
  const { t } = useTranslation('staff');
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const retry = useRetryAdminReport();
  const errorMessage = useErrorMessage();
  const rows = [
    { key: 'address', value: report.address_text },
    { key: 'city', value: report.city_name ?? '—' },
    { key: 'owner', value: report.owner_email ?? '—' },
    { key: 'created', value: dateOrDash(report.created_at) },
    { key: 'generated', value: dateOrDash(report.generated_at) },
    {
      key: 'attempts',
      value: t('smartCheck.reports.attempts', {
        attempts: report.generation_attempts,
        max: MAX_GENERATION_ATTEMPTS,
      }),
    },
    { key: 'errorCode', value: report.error_code ?? '—', isCode: true },
    { key: 'lastErrorCode', value: report.last_error_code ?? '—', isCode: true },
    { key: 'lastErrorAt', value: dateOrDash(report.last_error_at) },
    { key: 'retriedAt', value: dateOrDash(report.admin_retried_at) },
    { key: 'retriedBy', value: report.admin_retried_by_email ?? '—' },
    { key: 'snapshot', value: report.snapshot_id ?? '—', isCode: true },
    {
      key: 'score',
      value:
        report.status === 'ready' && report.overall_score !== null
          ? String(Math.round(report.overall_score))
          : '—',
    },
  ] as const;

  return (
    <Sheet
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
    >
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-110">
        <SheetHeader className="border-b border-border-subtle px-5 py-4">
          <SheetTitle className="text-h4">
            {t('smartCheck.reports.sheet.title', { number: report.number })}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {t('smartCheck.reports.sheet.description')}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4.5 p-5">
          <AdminReportStatus report={report} />
          <dl className="flex flex-col">
            {rows.map((row) => (
              <div
                key={row.key}
                className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 border-b border-border-subtle py-2.5 text-body-sm"
              >
                <dt className="text-muted-foreground">
                  {t(`smartCheck.reports.sheet.rows.${row.key}`)}
                </dt>
                <dd
                  className={
                    'isCode' in row ? 'font-mono text-meta break-all' : 'font-semibold break-words'
                  }
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2.5">
            <Button asChild variant="outline" size="md">
              <Link to="/check/result/$reportId" params={{ reportId: report.id }}>
                <ExternalLinkIcon aria-hidden />
                {t('smartCheck.reports.sheet.openReport')}
              </Link>
            </Button>
            {report.can_retry ? (
              <ConfirmDialog
                isOpen={isConfirmOpen}
                onOpenChange={(isOpen) => {
                  setIsConfirmOpen(isOpen);
                  if (!isOpen) {
                    retry.reset();
                  }
                }}
                trigger={
                  <Button type="button" variant="default" size="md">
                    <RotateCcwIcon aria-hidden />
                    {t('smartCheck.reports.retry.action')}
                  </Button>
                }
                title={t('smartCheck.reports.retry.title', { number: report.number })}
                description={t('smartCheck.reports.retry.description')}
                confirmLabel={t('smartCheck.reports.retry.confirm')}
                pendingLabel={t('smartCheck.reports.retry.pending')}
                confirmIcon={RotateCcwIcon}
                isPending={retry.isPending}
                onConfirm={() => {
                  retry.reset();
                  retry.mutate(report.id, {
                    onSuccess: () => {
                      setIsConfirmOpen(false);
                      onRetried(report);
                    },
                  });
                }}
              >
                {retry.isError ? (
                  <Alert tone="error">
                    <CircleAlertIcon aria-hidden />
                    <AlertDescription>{errorMessage(retry.error)}</AlertDescription>
                  </Alert>
                ) : null}
              </ConfirmDialog>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
