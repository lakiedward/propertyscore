import { TriangleAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

type OutsideCoverageNoticeProps = {
  description: string;
};

export function OutsideCoverageNotice({ description }: OutsideCoverageNoticeProps) {
  const { t } = useTranslation('common');

  return (
    <Alert tone="warning">
      <TriangleAlertIcon aria-hidden />
      <AlertTitle className="font-bold">{t('addressPicker.outsideTitle')}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  );
}
