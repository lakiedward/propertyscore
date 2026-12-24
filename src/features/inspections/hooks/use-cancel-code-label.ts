import { useTranslation } from 'react-i18next';
import { Constants } from '@/lib/supabase/database.types';
import { oneOf } from '@/lib/utils';

export function useCancelCodeLabel() {
  const { t } = useTranslation('inspections');
  return (value: string) => {
    const code = oneOf(Constants.public.Enums.inspection_cancel_code, value);
    return code ? t(`schedule.cancelCode.${code}`) : t('appointments.status.cancelled');
  };
}
