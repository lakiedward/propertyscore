import { useTranslation } from 'react-i18next';
import type { AppointmentNotice } from '../inspection.utils';

export function useAppointmentNotice() {
  const { t } = useTranslation('inspections');
  const { t: tCommon } = useTranslation('common');

  return (notice: AppointmentNotice | null): string | null => {
    switch (notice) {
      case 'alreadyMoved':
        return tCommon('errors.reasons.reschedule_already_used');
      case 'tooLate':
        return tCommon('errors.reasons.reschedule_too_late');
      case 'started':
        return t('appointments.started');
      case 'locked':
        return tCommon('errors.reasons.inspection_locked');
      case 'done':
        return t('appointments.locked');
      case null:
        return null;
    }
  };
}
