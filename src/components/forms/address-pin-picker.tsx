import { cva } from 'class-variance-authority';
import { LocateFixedIcon, MapPinnedIcon, MoveIcon } from 'lucide-react';
import { useState } from 'react';
import { AddressAutocomplete } from '@/components/forms/address-autocomplete';
import { AddressPinMap, type AddressPinTone } from '@/components/map/address-pin-map';
import {
  AddressPinSummary,
  type AddressPinSummaryLabels,
} from '@/components/map/address-pin-summary';
import { Button } from '@/components/ui/button';
import { FieldLabel } from '@/components/ui/field';
import type { PinnedAddress } from '@/hooks/use-pinned-address';
import { cn } from '@/lib/utils';

const LOCATE_VARIANT = {
  physical: 'ghost',
  smartcheck: 'ghostInfo',
} as const satisfies Record<AddressPinTone, 'ghost' | 'ghostInfo'>;

const locateVariants = cva('touch-target', {
  variants: {
    tone: { physical: 'bg-step-leaf-surface', smartcheck: 'bg-info-surface' },
  },
});

const hintVariants = cva(
  'pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-caption font-bold shadow-md',
  {
    variants: {
      tone: {
        physical: 'bg-primary/90 text-primary-foreground',
        smartcheck: 'bg-info/90 text-info-foreground',
      },
    },
  },
);

export type AddressPinPickerLabels = AddressPinSummaryLabels & {
  label: string;
  placeholder: string;
  empty: (query: string) => string;
  typeAddress: string;
  searchSlow: string;
  searchError: string;
  locate: string;
  locateError: string;
  mapLabel: string;
  mapHint: string;
  mapError: string;
  pinLabel: string;
  noPin: string;
};

type AddressPinPickerProps = {
  id: string;
  tone: AddressPinTone;
  labels: AddressPinPickerLabels;
  location: PinnedAddress;
  isAddressInvalid: boolean;
  isPinInvalid: boolean;
  describedBy: string | undefined;
  mapClassName: string;
  labelClassName?: string;
};

export function AddressPinPicker({
  id,
  tone,
  labels,
  location,
  isAddressInvalid,
  isPinInvalid,
  describedBy,
  mapClassName,
  labelClassName,
}: AddressPinPickerProps) {
  const [isLocateFailed, setIsLocateFailed] = useState(false);
  const { search } = location;
  const isAddressMissing =
    location.pin !== null && location.address === '' && !location.isResolving;
  const fieldStatus = search.isSlow
    ? labels.searchSlow
    : search.isError
      ? labels.searchError
      : isAddressMissing
        ? labels.typeAddress
        : undefined;

  const handleLocate = () => {
    setIsLocateFailed(false);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        void location.movePin([coords.longitude, coords.latitude], true);
      },
      () => {
        setIsLocateFailed(true);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <FieldLabel
          id={`${id}-label`}
          htmlFor={id}
          className={cn('text-label font-bold', labelClassName)}
        >
          {labels.label}
        </FieldLabel>
        <AddressAutocomplete
          id={id}
          label={labels.label}
          placeholder={labels.placeholder}
          value={location.address}
          suggestions={search.matches}
          isSearching={search.isSearching}
          emptyText={search.isEmpty ? labels.empty(search.query) : undefined}
          isInvalid={isAddressInvalid}
          describedBy={describedBy}
          onValueChange={location.setAddress}
          onSelect={location.chooseMatch}
          action={
            'geolocation' in navigator ? (
              <Button
                type="button"
                variant={LOCATE_VARIANT[tone]}
                size="icon-sm"
                aria-label={labels.locate}
                title={labels.locate}
                onClick={handleLocate}
                className={locateVariants({ tone })}
              >
                <LocateFixedIcon aria-hidden />
              </Button>
            ) : null
          }
        />
        <p role="status" className="text-small text-ink-soft empty:sr-only">
          {fieldStatus}
        </p>
        {isLocateFailed ? (
          <p className="text-caption text-muted-foreground">{labels.locateError}</p>
        ) : null}
      </div>
      <AddressPinMap
        tone={tone}
        label={labels.mapLabel}
        pinLabel={labels.pinLabel}
        errorText={labels.mapError}
        pin={location.pin}
        focusRequest={location.focusRequest}
        isPickable
        isInvalid={isPinInvalid}
        onPin={(position) => {
          void location.movePin(position);
        }}
        className={mapClassName}
      >
        <span className={hintVariants({ tone })}>
          <MoveIcon aria-hidden className="size-3.5" />
          {labels.mapHint}
        </span>
      </AddressPinMap>
      {location.pin ? (
        <AddressPinSummary
          tone={tone}
          labels={labels}
          address={location.address}
          pin={location.pin}
          reverseState={location.reverseState}
        />
      ) : (
        <p className="flex items-center gap-2 rounded-lg bg-surface-sunken px-4 py-3 text-small text-muted-foreground">
          <MapPinnedIcon aria-hidden className="size-4 shrink-0" />
          {labels.noPin}
        </p>
      )}
    </div>
  );
}
