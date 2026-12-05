import { LocateFixedIcon, MapPinnedIcon, MoveIcon } from 'lucide-react';
import { useState } from 'react';
import { AddressAutocomplete } from '@/components/forms/address-autocomplete';
import { AddressPinMap, type AddressPinTone } from '@/components/map/address-pin-map';
import {
  AddressPinSummary,
  type AddressPinSummaryLabels,
} from '@/components/map/address-pin-summary';
import { Button } from '@/components/ui/button';
import { useAddressSearch } from '@/hooks/use-address-search';
import type { PinnedAddress } from '@/hooks/use-pinned-address';
import { cn } from '@/lib/utils';

const TONE = {
  physical: {
    locate: { variant: 'ghost', className: 'bg-step-leaf-surface' },
    hint: 'bg-primary/92 text-primary-foreground',
  },
  smartcheck: {
    locate: { variant: 'ghostInfo', className: 'bg-info-surface' },
    hint: 'bg-info/92 text-info-foreground',
  },
} as const satisfies Record<
  AddressPinTone,
  {
    locate: { variant: 'ghost' | 'ghostInfo'; className: string };
    hint: string;
  }
>;

export type AddressPinPickerLabels = AddressPinSummaryLabels & {
  label: string;
  placeholder: string;
  empty: (query: string) => string;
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
  const [isTyping, setIsTyping] = useState(false);
  const [isLocateFailed, setIsLocateFailed] = useState(false);
  const search = useAddressSearch(location.address, isTyping);
  const colors = TONE[tone];

  const handleLocate = () => {
    setIsLocateFailed(false);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setIsTyping(false);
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
        <label
          id={`${id}-label`}
          htmlFor={id}
          className={cn('text-label font-bold', labelClassName)}
        >
          {labels.label}
        </label>
        <AddressAutocomplete
          id={id}
          label={labels.label}
          placeholder={labels.placeholder}
          value={location.address}
          suggestions={search.matches}
          isSearching={search.isSearching}
          emptyText={
            search.isError
              ? labels.searchError
              : search.isEmpty
                ? labels.empty(search.query)
                : undefined
          }
          isInvalid={isAddressInvalid}
          describedBy={describedBy}
          onValueChange={(value) => {
            setIsTyping(true);
            location.setAddress(value);
          }}
          onSelect={(match) => {
            setIsTyping(false);
            location.chooseMatch(match);
          }}
          action={
            'geolocation' in navigator ? (
              <Button
                type="button"
                variant={colors.locate.variant}
                size="icon-sm"
                aria-label={labels.locate}
                title={labels.locate}
                onClick={handleLocate}
                className={colors.locate.className}
              >
                <LocateFixedIcon aria-hidden />
              </Button>
            ) : null
          }
        />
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
          setIsTyping(false);
          void location.movePin(position);
        }}
        className={mapClassName}
      >
        <span
          className={cn(
            'pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-caption font-bold shadow-md',
            colors.hint,
          )}
        >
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
