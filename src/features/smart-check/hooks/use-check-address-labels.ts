import { useTranslation } from 'react-i18next';
import type { AddressPinPickerLabels } from '@/components/forms/address-pin-picker';

export function useCheckAddressLabels(): AddressPinPickerLabels {
  const { t } = useTranslation('smartCheck');
  return {
    label: t('check.address.label'),
    placeholder: t('check.address.placeholder'),
    empty: (query) => t('check.address.empty', { query }),
    searchError: t('check.address.searchError'),
    locate: t('check.address.locate'),
    locateError: t('check.address.locateError'),
    mapLabel: t('check.address.mapLabel'),
    mapHint: t('check.address.mapHint'),
    mapError: t('check.address.mapError'),
    pinLabel: t('check.address.pinLabel'),
    noPin: t('check.address.noPin'),
    coordinates: (lat, lng) => t('check.address.coordinates', { lat, lng }),
    resolving: t('check.address.resolving'),
    noReverse: t('check.address.noReverse'),
    manualHint: t('check.address.manualHint'),
    addressMissing: t('check.address.addressMissing'),
  };
}
