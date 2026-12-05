import { useTranslation } from 'react-i18next';
import type { AddressPinPickerLabels } from '@/components/forms/address-pin-picker';
import { useAddressPinPickerLabels } from '@/hooks/use-address-pin-picker-labels';

export function useBookingAddressLabels(): AddressPinPickerLabels {
  const { t } = useTranslation('inspections');
  return useAddressPinPickerLabels({
    label: t('booking.address.label'),
    manualHint: t('booking.address.manualHint'),
  });
}
