import { useTranslation } from 'react-i18next';
import type { AddressPinPickerLabels } from '@/components/forms/address-pin-picker';
import { useAddressPinPickerLabels } from '@/hooks/use-address-pin-picker-labels';

export function useCheckAddressLabels(): AddressPinPickerLabels {
  const { t } = useTranslation('smartCheck');
  return useAddressPinPickerLabels({
    label: t('check.address.label'),
    manualHint: t('check.address.manualHint'),
  });
}
