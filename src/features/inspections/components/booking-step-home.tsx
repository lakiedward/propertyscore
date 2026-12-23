import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { MapPinCheckIcon, MapPinOffIcon } from 'lucide-react';
import { useId, type SubmitEvent } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { OutsideCoverageNotice } from '@/components/feedback/outside-coverage-notice';
import { AddressPinPicker } from '@/components/forms/address-pin-picker';
import { EmptyState } from '@/components/layout/empty-state';
import type { LngLat } from '@/components/map/map.config';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Field } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { usePinnedAddress } from '@/hooks/use-pinned-address';
import { formatList } from '@/i18n/format';
import { useValidationMessage } from '@/i18n/validation';
import { COVERED_CITIES } from '@/lib/geocoding/address-match';
import { wizardPanelVariants } from '@/components/layout/wizard-panel';
import { inspectionQueries } from '../api/inspections.queries';
import {
  homeFormSchema,
  toBookingHome,
  toHomeFormValues,
  type HomeFormValues,
} from '../booking.schemas';
import { useBookingStore } from '../booking.store';
import { useBookingAddressLabels } from '../hooks/use-booking-address-labels';
import type { InspectionCity } from '../inspection.types';
import { inspectionCityIdAt } from '../inspection.utils';
import { BookingHomeDetails } from './booking-home-details';

const DETAIL_FIELDS = ['areaM2', 'yearBuilt', 'floor', 'buildingFloors'] as const;

type BookingStepHomeProps = {
  formId: string;
  onSaved: () => void;
};

export function BookingStepHome({ formId, onSaved }: BookingStepHomeProps) {
  const { t } = useTranslation('inspections');
  const cities = useQuery(inspectionQueries.cities());

  if (cities.isPending) {
    return <Skeleton className="h-150 rounded-photo" />;
  }
  if (cities.isError && !cities.data) {
    return <EmptyState kind="error" title={t('booking.address.citiesError')} />;
  }
  return <HomeForm formId={formId} onSaved={onSaved} cities={cities.data} />;
}

type HomeFormProps = BookingStepHomeProps & { cities: readonly InspectionCity[] };

function HomeForm({ formId, onSaved, cities }: HomeFormProps) {
  const { t } = useTranslation('inspections');
  const validationMessage = useValidationMessage();
  const labels = useBookingAddressLabels();
  const home = useBookingStore((state) => state.home);
  const prefill = useBookingStore((state) => state.prefill);
  const saveHome = useBookingStore((state) => state.saveHome);
  const addressId = useId();
  const storedValues = home ? toHomeFormValues(home) : (prefill ?? toHomeFormValues(null));
  const storedPin: LngLat | null = storedValues.pin
    ? [storedValues.pin.lng, storedValues.pin.lat]
    : null;
  const form = useForm<HomeFormValues>({
    resolver: zodResolver(homeFormSchema),
    shouldFocusError: false,
    defaultValues: { ...storedValues, cityId: inspectionCityIdAt(storedPin, cities) },
  });
  const location = usePinnedAddress({
    address: storedValues.addressText,
    pin: storedPin,
    onChange: ({ address, pin, isResolving }) => {
      const shouldValidate = form.formState.isSubmitted && !isResolving;
      form.setValue('addressText', address, { shouldValidate });
      form.setValue('pin', pin ? { lng: pin[0], lat: pin[1] } : null, { shouldValidate });
      form.setValue('cityId', inspectionCityIdAt(pin, cities), { shouldValidate });
    },
  });
  const cityId = useWatch({ control: form.control, name: 'cityId' });
  const city = cities.find((option) => option.id === cityId);
  const isCovered = city?.has_inspectors ?? false;
  const isOutside = location.pin !== null && !city;
  const pinError = validationMessage(form.formState.errors.pin?.message);

  const submitHome = form.handleSubmit(
    (values) => {
      const saved = toBookingHome(values);
      if (!saved || !isCovered) {
        return;
      }
      saveHome(saved);
      onSaved();
    },
    (errors) => {
      if (errors.addressText ?? errors.pin) {
        form.setFocus('addressText');
        return;
      }
      const invalidDetail = DETAIL_FIELDS.find((name) => errors[name]);
      if (invalidDetail) {
        form.setFocus(invalidDetail);
      }
    },
  );

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    if (location.isResolving) {
      event.preventDefault();
      return;
    }
    void submitHome(event);
  };

  return (
    <form
      id={formId}
      onSubmit={handleSubmit}
      noValidate
      className={wizardPanelVariants({ tone: 'physical', padding: 'flush' })}
    >
      <div className="flex flex-col gap-4 pb-6 w820:p-6">
        <SectionHead
          number={1}
          title={t('booking.address.title')}
          text={t('booking.address.text')}
        />
        <Controller
          name="addressText"
          control={form.control}
          render={({ field, fieldState }) => {
            const addressError = validationMessage(fieldState.error?.message);
            return (
              <Field data-invalid={(addressError ?? pinError) !== undefined}>
                <AddressPinPicker
                  id={addressId}
                  tone="physical"
                  labels={labels}
                  location={location}
                  fieldRef={field.ref}
                  addressError={addressError}
                  pinError={addressError === undefined ? pinError : undefined}
                  mapClassName="h-75 sm:h-95"
                />
              </Field>
            );
          }}
        />
        {isOutside ? (
          <OutsideCoverageNotice
            description={t('booking.address.outside', {
              cities: formatList(COVERED_CITIES.map((covered) => covered.name)),
            })}
          />
        ) : null}
        {city && !isCovered ? (
          <Alert tone="warning" className="gap-3 p-4 has-[>svg]:gap-x-2.5">
            <MapPinOffIcon aria-hidden className="size-5" />
            <AlertTitle className="text-h4">
              {t('booking.address.noCoverage.title', { city: city.name })}
            </AlertTitle>
            <AlertDescription className="text-body">
              {t('booking.address.noCoverage.text')}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>
      {isOutside || (city && !isCovered) ? null : (
        <>
          <div className="flex flex-col gap-4 border-t border-border-subtle py-6 w820:p-6">
            <SectionHead
              number={2}
              title={t('booking.details.title')}
              text={t('booking.details.text')}
            />
            <BookingHomeDetails control={form.control} />
          </div>
          {city ? (
            <Alert
              tone="leaf"
              className="items-center rounded-none px-3.5 py-3 text-body-sm font-bold has-[>svg]:gap-x-2.5 sm:px-5 *:[svg]:row-span-1 *:[svg]:translate-y-0"
            >
              <MapPinCheckIcon aria-hidden className="size-5" />
              <span>{t('booking.address.covered', { city: city.name })}</span>
            </Alert>
          ) : null}
        </>
      )}
    </form>
  );
}

type SectionHeadProps = {
  number: number;
  title: string;
  text: string;
};

function SectionHead({ number, title, text }: SectionHeadProps) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-caption font-extrabold text-cta"
      >
        {number}
      </span>
      <div className="flex flex-col gap-0.5">
        <strong className="text-title-3xs">{title}</strong>
        <span className="text-small text-muted-foreground">{text}</span>
      </div>
    </div>
  );
}
