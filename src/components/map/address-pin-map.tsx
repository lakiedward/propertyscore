import { cva } from 'class-variance-authority';
import { MapPinIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WizardTone } from '@/components/navigation/wizard-tone';
import { ROMANIA_CENTER, ROMANIA_ZOOM } from '@/config/listings-explorer';
import { cn } from '@/lib/utils';
import { LazyMapCanvas } from './lazy-map-canvas';
import type { LngLat } from './map.config';

export type AddressPinTone = WizardTone;

const PIN_ZOOM = 17;
const PIN_MARKER_ID = 'address-pin';

const pinVariants = cva('size-10 text-card drop-shadow-md [&_circle]:fill-cta', {
  variants: {
    tone: {
      physical: 'fill-primary [&_circle]:stroke-primary',
      smartcheck: 'fill-info [&_circle]:stroke-info',
    },
    isPickable: { true: 'cursor-grab active:cursor-grabbing', false: '' },
  },
});

type AddressPinMapProps = {
  tone: AddressPinTone;
  label: string;
  pinLabel: string;
  errorText: string;
  pin: LngLat | null;
  focusRequest: number;
  isPickable: boolean;
  isInvalid?: boolean;
  className: string;
  children?: ReactNode;
  onPin: (position: LngLat) => void;
};

export function AddressPinMap({
  tone,
  label,
  pinLabel,
  errorText,
  pin,
  focusRequest,
  isPickable,
  isInvalid = false,
  className,
  children,
  onPin,
}: AddressPinMapProps) {
  const handlePin = isPickable ? onPin : undefined;

  return (
    <div
      data-invalid={isInvalid || undefined}
      className={cn(
        'relative overflow-hidden rounded-xl border border-border data-invalid:border-destructive',
        className,
      )}
    >
      <LazyMapCanvas
        label={label}
        center={pin ?? ROMANIA_CENTER}
        zoom={pin ? PIN_ZOOM : ROMANIA_ZOOM}
        focus={
          pin && focusRequest > 0
            ? { position: pin, zoom: PIN_ZOOM, requestId: focusRequest }
            : undefined
        }
        hasCooperativeGestures
        markers={
          pin
            ? [
                {
                  id: PIN_MARKER_ID,
                  position: pin,
                  onDragEnd: handlePin,
                  node: (
                    <MapPinIcon
                      role="img"
                      aria-label={pinLabel}
                      className={pinVariants({ tone, isPickable })}
                    />
                  ),
                },
              ]
            : []
        }
        onPick={handlePin}
        errorFallback={
          <p className="grid size-full place-items-center bg-surface-sunken p-4 text-small text-muted-foreground">
            {errorText}
          </p>
        }
        className="size-full rounded-none"
        fallbackClassName="size-full rounded-none"
      />
      {children}
    </div>
  );
}
