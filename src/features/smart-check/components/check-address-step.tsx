import { zodResolver } from '@hookform/resolvers/zod';
import { useId, type SubmitEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { AddressPinPicker } from '@/components/forms/address-pin-picker';
import type { LngLat } from '@/components/map/map.config';
import { Field, FieldError } from '@/components/ui/field';
import { usePinnedAddress } from '@/hooks/use-pinned-address';
import { useValidationMessage } from '@/i18n/validation';
import { findCoveredCity } from '@/lib/geocoding/address-match';
import { wizardPanelVariants } from '@/components/layout/wizard-panel';
import { useCheckAddressLabels } from '../hooks/use-check-address-labels';
import { useCoverageCheck } from '../hooks/use-coverage-check';
import {
  checkAddressFormSchema,
  type CheckAddressFormValues,
  type CheckDetailsSearch,
} from '../smart-check.schemas';
import { CheckOutsideNotice } from './check-outside-notice';
import { CheckSummaryBar } from './check-summary-bar';
import { cn } from '@/lib/utils';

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
  const validationMessage = useValidationMessage();
  const inputId = useId();
  const errorId = useId();
  const formId = useId();
  const labels = useCheckAddressLabels();
  const form = useForm<CheckAddressFormValues>({
    resolver: zodResolver(checkAddressFormSchema),
    defaultValues: {
      address: initialAddress,
      pin: initialPin ? { lng: initialPin[0], lat: initialPin[1] } : null,
    },
  });
  const location = usePinnedAddress({
    address: initialAddress,
    pin: initialPin,
    onChange: ({ address, pin, isResolving }) => {
      const shouldValidate = form.formState.isSubmitted && !isResolving;
      form.setValue('address', address, { shouldValidate });
      form.setValue('pin', pin ? { lng: pin[0], lat: pin[1] } : null, { shouldValidate });
    },
  });
  const coverage = useCoverageCheck({ address: location.address, pin: location.pin });
  const isOutside = location.pin !== null && findCoveredCity(location.pin) === undefined;
  const refusal = coverage.refusalAt(location.pin);
  const pinError = validationMessage(form.formState.errors.pin?.message);

  const submitAddress = form.handleSubmit(({ address, pin }) => {
    if (!pin || isOutside) {
      return;
    }
    const position: LngLat = [pin.lng, pin.lat];
    coverage.verify(position, () => {
      onContinue({ address, pin: position });
    });
  });

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    if (location.isResolving || coverage.isChecking) {
      event.preventDefault();
      return;
    }
    void submitAddress(event);
  };

  return (
    <>
      <form
        id={formId}
        noValidate
        aria-labelledby={`${inputId}-label`}
        aria-busy={coverage.isChecking}
        onSubmit={handleSubmit}
        className={cn('flex flex-col gap-4', wizardPanelVariants({ tone: 'smartcheck' }))}
      >
        <Controller
          name="address"
          control={form.control}
          render={({ fieldState }) => {
            const message = validationMessage(fieldState.error?.message) ?? pinError;
            return (
              <Field data-invalid={message !== undefined}>
                <AddressPinPicker
                  id={inputId}
                  tone="smartcheck"
                  labels={labels}
                  location={location}
                  isAddressInvalid={fieldState.invalid}
                  isPinInvalid={!fieldState.invalid && pinError !== undefined}
                  describedBy={message ? errorId : undefined}
                  mapClassName="h-72 w767:h-110"
                />
                <FieldError id={errorId} className="text-small font-semibold">
                  {message}
                </FieldError>
              </Field>
            );
          }}
        />
        {isOutside ? (
          <CheckOutsideNotice />
        ) : refusal ? (
          <CheckOutsideNotice reason={refusal} />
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
