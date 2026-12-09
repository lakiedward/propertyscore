import { TriangleAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { OutsideCoverageNotice } from '@/components/feedback/outside-coverage-notice';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { formatList } from '@/i18n/format';
import { COVERED_CITIES } from '@/lib/geocoding/address-match';
import type { CoverageRefusal } from '../api/smart-check.api';
import { useCoverageMessage } from '../hooks/use-coverage-message';

type CheckOutsideNoticeProps = {
  reason?: CoverageRefusal;
};

export function CheckOutsideNotice({ reason }: CheckOutsideNoticeProps) {
  const { t } = useTranslation('smartCheck');
  const coverageMessage = useCoverageMessage();

  if (reason === 'outside_coverage') {
    return <OutsideCoverageNotice description={coverageMessage(reason)} />;
  }
  if (reason !== undefined) {
    return (
      <Alert tone="warning">
        <TriangleAlertIcon aria-hidden />
        <AlertDescription>{coverageMessage(reason)}</AlertDescription>
      </Alert>
    );
  }
  return (
    <OutsideCoverageNotice
      description={t('check.address.outside', {
        cities: formatList(COVERED_CITIES.map((city) => city.name)),
      })}
    />
  );
}
