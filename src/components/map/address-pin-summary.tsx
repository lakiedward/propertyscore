import { cva } from 'class-variance-authority';
import { LoaderCircleIcon, MapPinCheckIcon } from 'lucide-react';
import type { ReverseState } from '@/hooks/use-pinned-address';
import { formatNumber } from '@/i18n/format';
import { cn } from '@/lib/utils';
import type { AddressPinTone } from './address-pin-map';
import type { LngLat } from './map.config';

const COORDINATE_DIGITS = 5;

const summaryVariants = cva('flex items-start gap-3.5 rounded-lg p-4', {
  variants: {
    tone: {
      physical: 'bg-step-leaf-surface',
      smartcheck: 'bg-category-education-surface',
    },
  },
});

const iconVariants = cva('grid size-8 shrink-0 place-items-center rounded-md bg-card', {
  variants: {
    tone: { physical: 'text-primary', smartcheck: 'text-info' },
  },
});

export type AddressPinSummaryLabels = {
  coordinates: (lat: string, lng: string) => string;
  resolving: string;
  noReverse: string;
  manualHint: string;
  addressMissing: string;
};

type AddressPinSummaryProps = {
  tone: AddressPinTone;
  labels: AddressPinSummaryLabels;
  address: string;
  pin: LngLat;
  reverseState: ReverseState;
  className?: string;
};

function formatCoordinate(value: number): string {
  return formatNumber(value, {
    minimumFractionDigits: COORDINATE_DIGITS,
    maximumFractionDigits: COORDINATE_DIGITS,
  });
}

export function AddressPinSummary({
  tone,
  labels,
  address,
  pin,
  reverseState,
  className,
}: AddressPinSummaryProps) {
  const isResolving = reverseState === 'resolving';
  const note =
    reverseState === 'notFound' || reverseState === 'failed' ? labels.noReverse : labels.manualHint;

  return (
    <div aria-live="polite" className={cn(summaryVariants({ tone }), className)}>
      <span aria-hidden className={iconVariants({ tone })}>
        {isResolving ? (
          <LoaderCircleIcon className="size-4.5 animate-spin" />
        ) : (
          <MapPinCheckIcon className="size-4.5" />
        )}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-body-sm font-extrabold break-words text-foreground">
          {isResolving ? labels.resolving : address || labels.addressMissing}
        </p>
        <p className="text-small text-ink-soft tabular-nums">
          {labels.coordinates(formatCoordinate(pin[1]), formatCoordinate(pin[0]))}
        </p>
        <p className="text-caption text-ink-soft">{note}</p>
      </div>
    </div>
  );
}
