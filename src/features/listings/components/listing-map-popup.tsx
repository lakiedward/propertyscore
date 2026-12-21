import type { ListingVerification } from '../listing.types';
import { ListingBadges } from './listing-badges';
import { Link } from '@tanstack/react-router';
import { cva } from 'class-variance-authority';
import { HouseIcon, MapPinIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { ListingPriceLabel } from './listing-price-label';

export type ListingMapPopupContent = {
  id: string;
  photoUrl: string | undefined;
  title: string;
  address: string;
  price: string;
  has_smart_check: boolean;
  verification: ListingVerification;
};

type ListingMapPopupProps = {
  variant: 'popup' | 'sheet';
  listing: ListingMapPopupContent | undefined;
  isRent: boolean;
  onClose: () => void;
};

const popupVariants = cva('relative text-foreground', {
  variants: {
    variant: {
      popup:
        'w-65 rounded-tile bg-card shadow-map-popup after:absolute after:-bottom-1.5 after:left-1/2 after:size-3 after:-translate-x-1/2 after:rotate-45 after:bg-card',
      sheet: 'flex gap-3',
    },
  },
});

const photoVariants = cva('shrink-0', {
  variants: {
    variant: {
      popup: 'h-35 w-full rounded-t-tile',
      sheet: 'size-27.5 rounded-lg',
    },
  },
});

const bodyVariants = cva('flex min-w-0 flex-col', {
  variants: {
    variant: {
      popup: 'px-3.5 pt-3 pb-3.5',
      sheet: 'flex-1',
    },
  },
});

const closeVariants = cva('absolute rounded-full border-0 bg-card text-brand shadow-map-control', {
  variants: {
    variant: {
      popup: 'top-2 right-2 size-7',
      sheet: '-top-2 -right-2 size-11 shadow-none',
    },
  },
});

function SheetProducts({ physical, smart }: { physical: boolean; smart: boolean }) {
  const { t } = useTranslation();
  const both = physical && smart;
  const item = cn(
    'flex min-w-0 flex-1 items-center justify-center px-2 py-2 text-center leading-tight',
    both ? 'flex-col gap-1' : 'gap-2',
  );
  const description = cn('text-caption', !both && 'border-l border-current pl-2');

  return (
    <ul className="mt-9 flex w-full overflow-hidden rounded-lg">
      {physical ? (
        <li className={cn(item, 'bg-trust-physical text-trust-physical-foreground')}>
          <HouseIcon aria-hidden className="size-6 shrink-0 text-trust-physical-mark" />
          <span className="text-small font-bold">{t('brand.physical')}</span>
          <span className={description}>{t('site.menu.services.physical')}</span>
        </li>
      ) : null}
      {smart ? (
        <li className={cn(item, 'bg-info text-info-foreground')}>
          <MapPinIcon aria-hidden className="size-6 shrink-0" />
          <span className="text-small font-bold">{t('brand.smartcheck')}</span>
          <span className={description}>{t('trust.areaReport')}</span>
        </li>
      ) : null}
    </ul>
  );
}

export function ListingMapPopup({ variant, listing, isRent, onClose }: ListingMapPopupProps) {
  const { t } = useTranslation(['listings', 'common']);

  const physical = listing?.verification === 'physical';
  const smart = listing?.has_smart_check === true;
  const showProducts = variant === 'sheet' && (physical || smart);

  return (
    <div
      className={cn(
        popupVariants({ variant }),
        variant === 'sheet' && (showProducts ? 'flex-wrap' : 'pr-10'),
      )}
    >
      {showProducts ? <SheetProducts physical={physical} smart={smart} /> : null}
      {listing ? (
        <>
          {listing.photoUrl ? (
            <img
              src={listing.photoUrl}
              alt=""
              className={cn(
                photoVariants({ variant }),
                'block bg-surface-alt object-cover',
                variant === 'popup' &&
                  listing.has_smart_check &&
                  (listing.verification === 'physical' ? 'h-17' : 'h-24'),
              )}
            />
          ) : null}
          <div className={cn(bodyVariants({ variant }), 'gap-0.75')}>
            {variant === 'popup' ? <ListingBadges listing={listing} /> : null}
            <strong className="mt-1 text-body leading-tight">{listing.title}</strong>
            <span className="text-meta text-muted-foreground">{listing.address}</span>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <ListingPriceLabel price={listing.price} isRent={isRent} look="popup" />
              <Button
                asChild
                size="sm"
                className={cn(
                  'rounded-md px-3 text-meta font-control',
                  variant === 'sheet' ? 'min-h-11' : 'h-9',
                )}
              >
                <Link to="/listings/$listingId" params={{ listingId: listing.id }}>
                  {t('listings:explore.popup.viewListing')}
                </Link>
              </Button>
            </div>
          </div>
        </>
      ) : (
        <>
          <Skeleton
            className={cn(photoVariants({ variant }), variant === 'popup' && 'rounded-b-none')}
          />
          <div className={cn(bodyVariants({ variant }), 'flex-1 gap-2')}>
            <Skeleton className="mt-1 h-5 w-4/5" />
            <Skeleton className="h-3.5 w-3/5" />
            <Skeleton className="mt-2 h-9 w-full" />
          </div>
        </>
      )}
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        aria-label={t('common:actions.close')}
        onClick={onClose}
        className={closeVariants({ variant })}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
