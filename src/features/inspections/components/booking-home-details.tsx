import { cva } from 'class-variance-authority';
import { Building2Icon, HouseIcon, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { Controller, useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { TextField } from '@/components/forms/text-field';
import { TilePicker } from '@/components/forms/tile-picker';
import type { HomeFormValues } from '../booking.schemas';
import type { PropertyType } from '../inspection.types';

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

const typeIconVariants = cva('grid size-10 shrink-0 place-items-center rounded-full', {
  variants: {
    isSelected: {
      true: 'bg-primary text-cta',
      false: 'bg-step-leaf-surface text-step-leaf-ink',
    },
  },
});

type BookingHomeDetailsProps = {
  control: Control<HomeFormValues>;
};

export function BookingHomeDetails({ control }: BookingHomeDetailsProps) {
  const { t } = useTranslation('inspections');
  const floorLegendId = useId();
  const propertyType = useWatch({ control, name: 'propertyType' });

  return (
    <>
      <Controller
        name="propertyType"
        control={control}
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
                    <span className={typeIconVariants({ isSelected })}>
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
          control={control}
          name="areaM2"
          label={t('booking.details.area')}
          suffix={t('booking.details.areaSuffix')}
          inputMode="decimal"
          hint={t('booking.details.areaHint')}
        />
        <TextField
          control={control}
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
                  control={control}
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
                  control={control}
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
    </>
  );
}
