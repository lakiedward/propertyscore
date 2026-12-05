import { useTranslation } from 'react-i18next';
import { OutsideCoverageNotice } from '@/components/feedback/outside-coverage-notice';
import { formatList } from '@/i18n/format';
import { COVERED_CITIES } from '@/lib/geocoding/address-match';

export function CheckOutsideNotice() {
  const { t } = useTranslation('smartCheck');

  return (
    <OutsideCoverageNotice
      description={t('check.address.outside', {
        cities: formatList(COVERED_CITIES.map((city) => city.name)),
      })}
    />
  );
}
