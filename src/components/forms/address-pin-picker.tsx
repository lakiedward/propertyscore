import { cva } from 'class-variance-authority';
import { LocateFixedIcon, MapPinnedIcon, MoveIcon } from 'lucide-react';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AddressAutocomplete } from '@/components/forms/address-autocomplete';
import { AddressPinMap, type AddressPinTone } from '@/components/map/address-pin-map';
import {
  AddressPinSummary,
  type AddressPinSummaryLabels,
} from '@/components/map/address-pin-summary';
import { Button } from '@/components/ui/button';
import { FieldError, FieldLabel } from '@/components/ui/field';
import type { PinnedAddress } from '@/hooks/use-pinned-address';
import { scrollToElementById } from '@/lib/scroll';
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
  searchErrorWithPin: string;
  locate: string;
  locateError: string;
  mapLabel: string;
  mapHint: string;
  mapError: string;
  pinLabel: string;
  noPin: string;
};

type AddressFieldHandle = { focus: () => void };

type AddressPinPickerProps = {
  id: string;
  tone: AddressPinTone;
  labels: AddressPinPickerLabels;
  location: PinnedAddress;
  addressError: string | undefined;
  pinError: string | undefined;
  fieldRef?: Ref<AddressFieldHandle>;
  mapClassName: string;
  labelClassName?: string;
};

export function AddressPinPicker({
  id,
  tone,
  labels,
  location,
  addressError,
  pinError,
  fieldRef,
  mapClassName,
  labelClassName,
}: AddressPinPickerProps) {
  const [isLocateFailed, setIsLocateFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const labelId = `${id}-label`;
  useImperativeHandle(
    fieldRef,
    () => ({
      focus: () => {
        inputRef.current?.focus({ preventScroll: true });
        scrollToElementById(labelId);
      },
    }),
    [labelId],
  );
  const { search } = location;
  const isAddressMissing =
    location.pin !== null && location.address === '' && !location.isResolving;
  const searchStatus = search.isSlow
    ? labels.searchSlow
    : search.isError
      ? location.pin
        ? labels.searchErrorWithPin
        : labels.searchError
      : undefined;
  const messageId = `${id}-message`;
  const pinErrorId = `${id}-pin-error`;
  const hasMessage = addressError !== undefined || searchStatus !== undefined || isAddressMissing;
  const describedBy = [hasMessage ? messageId : null, pinError ? pinErrorId : null]
    .filter((part) => part !== null)
    .join(' ');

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
          id={labelId}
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
          isInvalid={addressError !== undefined}
          describedBy={describedBy || undefined}
          inputRef={inputRef}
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
        <div id={messageId} className="min-h-lh text-small text-ink-soft">
          <p role="status">{addressError ? undefined : searchStatus}</p>
          {addressError ? (
            <FieldError className="text-small font-semibold">{addressError}</FieldError>
          ) : searchStatus === undefined && isAddressMissing ? (
            <p>{labels.typeAddress}</p>
          ) : null}
        </div>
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
        isInvalid={pinError !== undefined}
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
      <FieldError id={pinErrorId} className="text-small font-semibold">
        {pinError}
      </FieldError>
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
