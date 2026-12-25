import { CheckIcon, MoveIcon } from 'lucide-react';
import { useId, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AddressPinMap } from '@/components/map/address-pin-map';
import { AddressPinSummary } from '@/components/map/address-pin-summary';
import type { LngLat } from '@/components/map/map.config';
import { Button } from '@/components/ui/button';
import { usePinnedAddress } from '@/hooks/use-pinned-address';
import { findCoveredCity } from '@/lib/geocoding/address-match';
import { wizardPanelVariants } from '@/components/layout/wizard-panel';
import { useCheckAddressLabels } from '../hooks/use-check-address-labels';
import { useCoverageCheck } from '../hooks/use-coverage-check';
import { ADDRESS_MIN_LENGTH, type CheckDetailsSearch } from '../smart-check.schemas';
import { CheckOutsideNotice } from './check-outside-notice';
import { CheckSummaryBar } from './check-summary-bar';
import { cn } from '@/lib/utils';

type CheckConfirmStepProps = {
  address: string;
  pin: LngLat;
  details: CheckDetailsSearch;
  priceRon: number | null;
  onBack: (location: { address: string; pin: LngLat }) => void;
  onContinue: (location: { address: string; pin: LngLat }) => void;
};

export function CheckConfirmStep({
  address,
  pin,
  details,
  priceRon,
  onBack,
  onContinue,
}: CheckConfirmStepProps) {
  const { t } = useTranslation('smartCheck');
  const formId = useId();
  const labels = useCheckAddressLabels();
  const location = usePinnedAddress({ address, pin });
  const [isMoving, setIsMoving] = useState(false);
  const currentPin = location.pin ?? pin;
  const isOutside = findCoveredCity(currentPin) === undefined;
  const current = { address: location.address, pin: currentPin };
  const coverage = useCoverageCheck(current);
  const refusal = coverage.refusalAt(currentPin);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isOutside || location.isResolving || coverage.isChecking) {
      return;
    }
    if (location.address.trim().length < ADDRESS_MIN_LENGTH) {
      onBack(current);
      return;
    }
    coverage.verify(currentPin, () => {
      onContinue(current);
    });
  };

  return (
    <>
      <form
        id={formId}
        noValidate
        aria-label={t('check.confirm.question')}
        aria-busy={coverage.isChecking}
        onSubmit={handleSubmit}
        className={cn('flex flex-col gap-4', wizardPanelVariants({ tone: 'smartcheck' }))}
      >
        <AddressPinMap
          tone="smartcheck"
          label={labels.mapLabel}
          pinLabel={labels.pinLabel}
          errorText={labels.mapError}
          pin={currentPin}
          focusRequest={0}
          isPickable={isMoving}
          onPin={(position) => {
            void location.movePin(position);
          }}
          className="h-80 w767:h-110"
        >
          <span
            aria-live="polite"
            className="pointer-events-none absolute top-3 left-3 z-10 inline-flex max-w-[calc(100%-4.5rem)] items-center gap-2 rounded-full bg-info/90 px-3 py-1.5 text-caption font-bold text-info-foreground shadow-md"
          >
            <MoveIcon aria-hidden className="size-3.5 shrink-0" />
            {isMoving ? t('check.confirm.movingHelper') : t('check.confirm.helper')}
          </span>
        </AddressPinMap>
        <div className="flex flex-wrap items-center gap-4 border-t border-border-subtle pt-4">
          <AddressPinSummary
            tone="smartcheck"
            labels={labels}
            address={location.address}
            pin={currentPin}
            reverseState={location.reverseState}
            className="min-w-0 flex-1 basis-80 bg-transparent p-0"
          />
          <Button
            type="button"
            variant="outlineInfo"
            size="lg"
            aria-pressed={isMoving}
            onClick={() => {
              setIsMoving((value) => !value);
            }}
            className="flex-1 w767:flex-none"
          >
            {isMoving ? <CheckIcon aria-hidden /> : <MoveIcon aria-hidden />}
            {isMoving ? t('check.confirm.stopMoving') : t('check.confirm.move')}
          </Button>
        </div>
        {isOutside ? (
          <CheckOutsideNotice />
        ) : refusal ? (
          <CheckOutsideNotice reason={refusal} />
        ) : null}
      </form>
      <CheckSummaryBar
        step="confirm"
        address={location.address || undefined}
        addressHint={location.isResolving ? labels.resolving : undefined}
        details={details}
        priceRon={priceRon}
        next={{ kind: 'submit', formId, label: t('check.bar.continueTo.details') }}
        onBack={() => {
          onBack(current);
        }}
      />
    </>
  );
}
