import { useTranslation } from 'react-i18next';
import type { AddressPinPickerLabels } from '@/components/forms/address-pin-picker';

type OwnLabels = Pick<AddressPinPickerLabels, 'label' | 'manualHint'>;

export function useAddressPinPickerLabels({
  label,
  manualHint,
}: OwnLabels): AddressPinPickerLabels {
  const { t } = useTranslation('common');
  return {
    label,
    manualHint,
    placeholder: t('addressPicker.placeholder'),
    empty: (query) => t('addressPicker.empty', { query }),
    searchSlow: t('addressPicker.searchSlow'),
    searchError: t('addressPicker.searchError'),
    searchErrorWithPin: t('addressPicker.searchErrorWithPin'),
    locate: t('addressPicker.locate'),
    locateError: t('addressPicker.locateError'),
    mapLabel: t('addressPicker.mapLabel'),
    mapHint: t('addressPicker.mapHint'),
    mapError: t('addressPicker.mapError'),
    pinLabel: t('addressPicker.pinLabel'),
    noPin: t('addressPicker.noPin'),
    coordinates: (lat, lng) => t('addressPicker.coordinates', { lat, lng }),
    resolving: t('addressPicker.resolving'),
    noReverse: t('addressPicker.noReverse'),
    addressMissing: t('addressPicker.addressMissing'),
    typeAddress: t('addressPicker.typeAddress'),
  };
}
