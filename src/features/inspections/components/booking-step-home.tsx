import { cva } from 'class-variance-authority';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import {
  Building2Icon,
  HouseIcon,
  MapPinCheckIcon,
  MapPinOffIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from 'lucide-react';
import { useId } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  AddressPinPicker,
  type AddressPinPickerLabels,
} from '@/components/forms/address-pin-picker';
import { TextField } from '@/components/forms/text-field';
import { TilePicker } from '@/components/forms/tile-picker';
import { EmptyState } from '@/components/layout/empty-state';
import type { LngLat } from '@/components/map/map.config';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { usePinnedAddress } from '@/hooks/use-pinned-address';
import { formatList } from '@/i18n/format';
import { useValidationMessage } from '@/i18n/validation';
import { COVERED_CITIES, findCoveredCity } from '@/lib/geocoding/address-match';
import { cn } from '@/lib/utils';
import { inspectionQueries } from '../api/inspections.queries';
import {
  homeFormSchema,
  toBookingHome,
  toHomeFormValues,
  type HomeFormValues,
} from '../booking.schemas';
import { useBookingStore } from '../booking.store';
import type { InspectionCity, PropertyType } from '../inspection.types';

const PROPERTY_TYPES = [
  { value: 'apartment', icon: Building2Icon },
  { value: 'house', icon: HouseIcon },
] as const satisfies readonly { value: PropertyType; icon: LucideIcon }[];

const typeVariants = cva(
  'flex min-h-16 items-center gap-3 rounded-lg border-2 px-3.5 py-3 text-left hover:border-primary',
  {
    variants: {
      isSelected: {
        true: 'border-primary bg-step-leaf-soft',
        false: 'border-border bg-card',
      },
    },
  },
);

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

function cityIdAt(pin: LngLat | null, cities: readonly InspectionCity[]): string {
  const covered = pin ? findCoveredCity(pin) : undefined;
  return covered ? (cities.find((city) => city.slug === covered.slug)?.id ?? '') : '';
}

function HomeForm({ formId, onSaved, cities }: HomeFormProps) {
  const { t } = useTranslation('inspections');
  const validationMessage = useValidationMessage();
  const labels = useBookingAddressLabels();
  const home = useBookingStore((state) => state.home);
  const prefill = useBookingStore((state) => state.prefill);
  const saveHome = useBookingStore((state) => state.saveHome);
  const addressId = useId();
  const errorId = useId();
  const floorLegendId = useId();
  const defaultValues = home ? toHomeFormValues(home) : (prefill ?? toHomeFormValues(null));
  const form = useForm<HomeFormValues>({
    resolver: zodResolver(homeFormSchema),
    defaultValues,
  });
  const location = usePinnedAddress({
    address: defaultValues.addressText,
    pin: defaultValues.pin ? [defaultValues.pin.lng, defaultValues.pin.lat] : null,
    onChange: ({ address, pin }) => {
      const shouldValidate = form.formState.isSubmitted;
      form.setValue('addressText', address, { shouldValidate });
      form.setValue('pin', pin ? { lng: pin[0], lat: pin[1] } : null, { shouldValidate });
      form.setValue('cityId', cityIdAt(pin, cities), { shouldValidate });
    },
  });
  const cityId = useWatch({ control: form.control, name: 'cityId' });
  const propertyType = useWatch({ control: form.control, name: 'propertyType' });
  const { errors } = form.formState;
  const city = cities.find((option) => option.id === cityId);
  const isCovered = city?.has_inspectors ?? false;
  const isOutside = location.pin !== null && !city;
  const addressError = validationMessage(errors.addressText?.message);
  const pinError = validationMessage(errors.pin?.message);
  const visibleError = addressError ?? pinError;

  const handleSubmit = form.handleSubmit((values) => {
    const saved = toBookingHome(values);
    if (!saved || !isCovered) {
      return;
    }
    saveHome(saved);
    onSaved();
  });

  return (
    <form
      id={formId}
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      className="overflow-hidden rounded-photo border border-card bg-card shadow-card-soft"
    >
      <div className="flex flex-col gap-4 p-4.5 sm:p-6">
        <SectionHead
          number={1}
          title={t('booking.address.title')}
          text={t('booking.address.text')}
        />
        <AddressPinPicker
          id={addressId}
          tone="physical"
          labels={labels}
          location={location}
          isAddressInvalid={addressError !== undefined}
          isPinInvalid={addressError === undefined && pinError !== undefined}
          describedBy={visibleError ? errorId : undefined}
          mapClassName="h-75 sm:h-95"
        />
        {visibleError ? (
          <p id={errorId} role="alert" className="text-small font-semibold text-destructive">
            {visibleError}
          </p>
        ) : null}
        {isOutside ? (
          <Alert tone="warning">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle className="font-bold">{t('booking.address.outside.title')}</AlertTitle>
            <AlertDescription>
              {t('booking.address.outside.text', {
                cities: formatList(COVERED_CITIES.map((covered) => covered.name)),
              })}
            </AlertDescription>
          </Alert>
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
          <div className="flex flex-col gap-4 border-t border-border-subtle p-4.5 sm:p-6">
            <SectionHead
              number={2}
              title={t('booking.details.title')}
              text={t('booking.details.text')}
            />
            <Controller
              name="propertyType"
              control={form.control}
              render={({ field }) => (
                <TilePicker
                  value={field.value}
                  onChange={field.onChange}
                  legend={t('booking.details.type')}
                  isLegendHidden
                  className="grid grid-cols-2 gap-2.5"
                  options={PROPERTY_TYPES.map(({ value, icon: Icon }) => {
                    const isSelected = field.value === value;
                    return {
                      value,
                      className: typeVariants({ isSelected }),
                      content: (
                        <>
                          <span
                            className={cn(
                              'grid size-10 shrink-0 place-items-center rounded-full',
                              isSelected
                                ? 'bg-primary text-cta'
                                : 'bg-step-leaf-surface text-step-leaf-ink',
                            )}
                          >
                            <Icon aria-hidden className="size-5" />
                          </span>
                          <strong className="text-body">{t(`propertyType.${value}`)}</strong>
                        </>
                      ),
                    };
                  })}
                />
              )}
            />
            <div className="grid gap-3.5 md:grid-cols-3">
              <TextField
                control={form.control}
                name="areaM2"
                label={t('booking.details.area')}
                suffix={t('booking.details.areaSuffix')}
                inputMode="decimal"
                hint={t('booking.details.areaHint')}
              />
              <TextField
                control={form.control}
                name="yearBuilt"
                label={t('booking.details.year')}
                inputMode="numeric"
                hint={t('booking.details.yearHint')}
                maxLength={4}
              />
              {propertyType === 'apartment' ? (
                <fieldset aria-labelledby={floorLegendId} className="flex min-w-0 flex-col gap-1.5">
                  <span id={floorLegendId} className="text-label">
                    {t('booking.details.floor')}
                  </span>
                  <span className="-mt-0.5 mb-0.5 text-small text-muted-foreground">
                    {t('booking.details.floorHint')}
                  </span>
                  <div className="flex items-start gap-2">
                    <div className="flex-1">
                      <TextField
                        control={form.control}
                        name="floor"
                        label={t('booking.details.floorLabel')}
                        isLabelHidden
                        inputMode="numeric"
                        maxLength={2}
                      />
                    </div>
                    <span className="mt-2.5 text-body-sm text-muted-foreground">
                      {t('booking.details.of')}
                    </span>
                    <div className="flex-1">
                      <TextField
                        control={form.control}
                        name="buildingFloors"
                        label={t('booking.details.buildingFloors')}
                        isLabelHidden
                        inputMode="numeric"
                        maxLength={2}
                      />
                    </div>
                  </div>
                </fieldset>
              ) : null}
            </div>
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

function useBookingAddressLabels(): AddressPinPickerLabels {
  const { t } = useTranslation('inspections');
  return {
    label: t('booking.address.label'),
    placeholder: t('booking.address.placeholder'),
    empty: (query) => t('booking.address.empty', { query }),
    searchError: t('booking.address.searchError'),
    locate: t('booking.address.locate'),
    locateError: t('booking.address.locateError'),
    mapLabel: t('booking.address.mapLabel'),
    mapHint: t('booking.address.mapHint'),
    mapError: t('booking.address.mapError'),
    pinLabel: t('booking.address.pinLabel'),
    noPin: t('booking.address.noPin'),
    coordinates: (lat, lng) => t('booking.address.coordinates', { lat, lng }),
    resolving: t('booking.address.resolving'),
    noReverse: t('booking.address.noReverse'),
    manualHint: t('booking.address.manualHint'),
    addressMissing: t('booking.address.addressMissing'),
  };
}
