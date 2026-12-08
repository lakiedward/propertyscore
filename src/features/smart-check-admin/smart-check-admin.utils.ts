import type { AdminReport, AdminReportState } from './smart-check-admin.types';

export function adminReportState(report: AdminReport): AdminReportState {
  if (report.is_stuck) {
    return 'stuck';
  }
  return report.is_retrying ? 'retrying' : report.status;
}

export function adminReportError(report: AdminReport): string | null {
  return report.error_code ?? report.last_error_code;
}
