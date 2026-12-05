import { useId, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AddressPinPicker } from '@/components/forms/address-pin-picker';
import type { LngLat } from '@/components/map/map.config';
import { usePinnedAddress } from '@/hooks/use-pinned-address';
import { findCoveredCity } from '@/lib/geocoding/address-match';
import { useCheckAddressLabels } from '../hooks/use-check-address-labels';
import { ADDRESS_MIN_LENGTH, type CheckDetailsSearch } from '../smart-check.schemas';
import { CheckOutsideNotice } from './check-outside-notice';
import { CheckSummaryBar } from './check-summary-bar';

type CheckAddressStepProps = {
  priceRon: number | null;
  details: CheckDetailsSearch;
  initialAddress: string;
  initialPin: LngLat | null;
  onContinue: (location: { address: string; pin: LngLat }) => void;
};

export function CheckAddressStep({
  priceRon,
  details,
  initialAddress,
  initialPin,
  onContinue,
}: CheckAddressStepProps) {
  const { t } = useTranslation('smartCheck');
  const inputId = useId();
  const errorId = useId();
  const formId = useId();
  const labels = useCheckAddressLabels();
  const location = usePinnedAddress({ address: initialAddress, pin: initialPin });
  const [hasTriedContinue, setHasTriedContinue] = useState(false);
  const isOutside = location.pin !== null && findCoveredCity(location.pin) === undefined;
  const addressError =
    location.address.trim().length < ADDRESS_MIN_LENGTH ? t('check.address.required') : undefined;
  const pinError = location.pin === null ? t('check.address.pinRequired') : undefined;
  const visibleError = hasTriedContinue ? (addressError ?? pinError) : undefined;

  const handleContinue = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setHasTriedContinue(true);
    if (addressError || !location.pin || isOutside) {
      return;
    }
    onContinue({ address: location.address.trim(), pin: location.pin });
  };

  return (
    <>
      <form
        id={formId}
        noValidate
        aria-labelledby={`${inputId}-label`}
        onSubmit={handleContinue}
        className="flex flex-col gap-4 rounded-lg border border-card bg-card p-5 shadow-card-soft w767:p-7"
      >
        <AddressPinPicker
          id={inputId}
          tone="smartcheck"
          labels={labels}
          location={location}
          isAddressInvalid={visibleError === addressError && addressError !== undefined}
          isPinInvalid={visibleError === pinError && pinError !== undefined}
          describedBy={visibleError ? errorId : undefined}
          mapClassName="h-72 w767:h-110"
        />
        {isOutside ? <CheckOutsideNotice /> : null}
        {visibleError ? (
          <p id={errorId} role="alert" className="text-small font-semibold text-destructive">
            {visibleError}
          </p>
        ) : null}
      </form>
      <CheckSummaryBar
        step="address"
        address={undefined}
        details={details}
        priceRon={priceRon}
        next={{ kind: 'submit', formId, label: t('check.bar.continueTo.confirm') }}
        onBack={null}
      />
    </>
  );
}
