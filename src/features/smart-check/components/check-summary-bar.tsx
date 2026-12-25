import { BuildingIcon, MapPinIcon, ReceiptTextIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  WizardSummaryBar,
  type WizardNextAction,
  type WizardSummaryItem,
} from '@/components/navigation/wizard-summary-bar';
import { formatList, formatNumber, formatPrice } from '@/i18n/format';
import type { CheckDetailsSearch, CheckStep } from '../smart-check.schemas';

type CheckSummaryBarProps = {
  step: Exclude<CheckStep, 'done'>;
  address: string | undefined;
  addressHint?: string | undefined;
  details: CheckDetailsSearch;
  priceRon: number | null;
  next: WizardNextAction | null;
  onBack: (() => void) | null;
};

export function CheckSummaryBar({
  step,
  address,
  addressHint,
  details,
  priceRon,
  next,
  onBack,
}: CheckSummaryBarProps) {
  const { t, i18n } = useTranslation('smartCheck');
  const detailParts = [
    details.rooms === undefined ? null : t('check.bar.rooms', { count: details.rooms }),
    details.area === undefined
      ? null
      : t('check.bar.area', { area: formatNumber(details.area, { maximumFractionDigits: 1 }) }),
    details.floor === undefined
      ? null
      : details.floor === 0
        ? t('check.bar.groundFloor')
        : t('check.bar.floor', { floor: details.floor }),
    details.year === undefined ? null : t('check.bar.year', { year: details.year }),
  ].filter((part) => part !== null);
  const hasPassedDetails = step === 'payment';
  const items: WizardSummaryItem[] | null =
    step === 'address'
      ? null
      : [
          {
            key: 'address',
            icon: MapPinIcon,
            label: t('check.bar.address'),
            value: address ?? addressHint ?? t('check.bar.pending', { step: 1 }),
            isDone: address !== undefined,
          },
          {
            key: 'details',
            icon: BuildingIcon,
            label: t('check.bar.details'),
            value:
              detailParts.length > 0
                ? formatList(detailParts)
                : hasPassedDetails
                  ? t('check.bar.noDetails')
                  : t('check.bar.optional', { step: 3 }),
            isDone: hasPassedDetails,
          },
          {
            key: 'price',
            icon: ReceiptTextIcon,
            label: t('check.bar.total'),
            value:
              priceRon === null
                ? t('check.bar.pending', { step: 4 })
                : formatPrice(priceRon, 'RON', i18n.resolvedLanguage),
            isDone: false,
          },
        ];

  return (
    <WizardSummaryBar
      tone="smartcheck"
      label={t('check.bar.label')}
      listLabel={t('check.bar.listLabel')}
      backLabel={t('check.bar.back')}
      items={items}
      nextHint={step === 'address' ? t('check.bar.next', { step: t('check.steps.confirm') }) : null}
      next={next}
      onBack={onBack}
    />
  );
}
