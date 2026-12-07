import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/feedback/status-pill';
import type { AdminReport, AdminReportState } from '../smart-check-admin.types';
import { adminReportState } from '../smart-check-admin.utils';

const STATE_TONE = {
  pending_payment: 'neutral',
  queued: 'info',
  generating: 'info',
  retrying: 'warning',
  ready: 'success',
  failed: 'error',
  stuck: 'warning',
} as const satisfies Record<AdminReportState, 'neutral' | 'info' | 'warning' | 'success' | 'error'>;

export function AdminReportStatus({ report }: { report: AdminReport }) {
  const { t } = useTranslation('staff');
  const state = adminReportState(report);

  return (
    <StatusPill
      shape="tag"
      tone={STATE_TONE[state]}
      label={t(`smartCheck.reports.state.${state}`)}
    />
  );
}
