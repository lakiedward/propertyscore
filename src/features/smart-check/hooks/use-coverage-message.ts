import { useTranslation } from 'react-i18next';
import { formatList } from '@/i18n/format';
import { COVERED_CITIES } from '@/lib/geocoding/address-match';
import type { CoverageRefusal } from '../api/smart-check.api';

export function useCoverageMessage() {
  const { t } = useTranslation('smartCheck');
  return (reason: CoverageRefusal) =>
    t(`check.coverage.${reason}`, {
      cities: formatList(COVERED_CITIES.map((city) => city.name)),
    });
}
