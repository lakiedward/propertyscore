import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type UIEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/feedback/status-pill';
import { EmptyState } from '@/components/layout/empty-state';
import { LoadMoreButton } from '@/components/layout/load-more-button';
import { ListingCard } from '@/components/property/listing-card';
import { Skeleton } from '@/components/ui/skeleton';
import { BELOW_MD_QUERY, TABLET_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { formatPrice, toCurrency } from '@/i18n/format';
import type { OwnerListing } from '../api/listings.api';
import { listingQueries } from '../api/listings.queries';
import { getListingMediumUrl, getListingThumbUrl } from '../api/listings.storage';
import { useCardFacts } from '../hooks/use-card-facts';
import { LISTING_STATUS_META } from '../listing-status';
import { ListingPriceLabel } from './listing-price-label';

const GRID_CLASS = 'grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4';

const ROW_CLASS =
  'scrollbar-none flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-1';

const PHONE_BATCH = 3;

const ROW_END_THRESHOLD_PX = 120;

const LIST_CLASS =
  'flex max-h-88 flex-col divide-y divide-border-subtle overflow-y-auto overscroll-y-contain rounded-lg border border-border-subtle bg-card';

type OwnerListingsProps = {
  ownerId: string;
};

export function OwnerListings({ ownerId }: OwnerListingsProps) {
  const { t } = useTranslation('listings');
  const listings = useInfiniteQuery(listingQueries.owner(ownerId));
  const items = listings.data?.pages.flatMap((page) => page.items) ?? [];
  const isPhone = useMediaQuery(BELOW_MD_QUERY);
  const isTablet = useMediaQuery(TABLET_QUERY);
  const [phoneCount, setPhoneCount] = useState(PHONE_BATCH);

  const handleRowScroll = (event: UIEvent<HTMLUListElement>) => {
    const row = event.currentTarget;
    if (row.scrollLeft + row.clientWidth < row.scrollWidth - ROW_END_THRESHOLD_PX) {
      return;
    }
    if (phoneCount < items.length) {
      setPhoneCount((count) => count + PHONE_BATCH);
    } else if (listings.hasNextPage && !listings.isFetchingNextPage) {
      void listings.fetchNextPage();
      setPhoneCount((count) => count + PHONE_BATCH);
    }
  };

  const handleListScroll = (event: UIEvent<HTMLUListElement>) => {
    const list = event.currentTarget;
    if (list.scrollTop + list.clientHeight < list.scrollHeight - ROW_END_THRESHOLD_PX) {
      return;
    }
    if (listings.hasNextPage && !listings.isFetchingNextPage) {
      void listings.fetchNextPage();
    }
  };

  if (listings.isPending) {
    return (
      <div className={isPhone ? ROW_CLASS : GRID_CLASS}>
        <Skeleton className="aspect-4/3 rounded-xl max-md:w-4/5 max-md:shrink-0" />
        <Skeleton className="aspect-4/3 rounded-xl" />
        <Skeleton className="aspect-4/3 rounded-xl" />
      </div>
    );
  }

  if (listings.isError && items.length === 0) {
    return (
      <EmptyState
        kind="error"
        title={t('owner.error.title')}
        description={t('owner.error.description')}
      />
    );
  }

  if (items.length === 0) {
    return <EmptyState title={t('owner.empty.title')} description={t('owner.empty.description')} />;
  }

  if (isTablet) {
    return (
      <ul className={LIST_CLASS} onScroll={handleListScroll}>
        {items.map((listing) => (
          <li key={listing.id}>
            <OwnerListingRow listing={listing} />
          </li>
        ))}
        {listings.isFetchingNextPage ? (
          <li className="p-3">
            <Skeleton className="h-18 rounded-md" />
          </li>
        ) : null}
      </ul>
    );
  }

  if (isPhone) {
    return (
      <ul className={ROW_CLASS} onScroll={handleRowScroll}>
        {items.slice(0, phoneCount).map((listing) => (
          <li key={listing.id} className="flex w-4/5 shrink-0 snap-start">
            <OwnerListingCard listing={listing} />
          </li>
        ))}
        {listings.isFetchingNextPage ? (
          <li className="flex w-4/5 shrink-0">
            <Skeleton className="aspect-4/3 w-full rounded-xl" />
          </li>
        ) : null}
      </ul>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className={GRID_CLASS}>
        {items.map((listing) => (
          <li key={listing.id} className="flex">
            <OwnerListingCard listing={listing} />
          </li>
        ))}
      </ul>
      {listings.hasNextPage ? (
        <div className="flex justify-center">
          <LoadMoreButton
            label={t('owner.more')}
            isLoading={listings.isFetchingNextPage}
            onLoadMore={() => void listings.fetchNextPage()}
          />
        </div>
      ) : null}
    </div>
  );
}

type OwnerListingCardProps = {
  listing: OwnerListing;
};

function OwnerListingCard({ listing }: OwnerListingCardProps) {
  const { t } = useTranslation('myListings');
  const cardFacts = useCardFacts();
  const meta = LISTING_STATUS_META[listing.status];

  return (
    <ListingCard
      layout="stacked"
      photoUrl={listing.photo_path ? getListingMediumUrl(listing.photo_path) : undefined}
      title={
        listing.status === 'approved' ? (
          <Link to="/listings/$listingId" params={{ listingId: listing.id }}>
            {listing.title}
          </Link>
        ) : (
          listing.title
        )
      }
      price={
        <ListingPriceLabel
          price={formatPrice(listing.price, toCurrency(listing.currency))}
          isRent={listing.transaction === 'rent'}
          look="stacked"
        />
      }
      facts={cardFacts(listing.rooms, listing.area_m2)}
      location={listing.city}
      status={
        <StatusPill tone={meta.tone} icon={meta.icon} label={t(`status.${listing.status}`)} />
      }
    />
  );
}

type OwnerListingRowProps = {
  listing: OwnerListing;
};

function OwnerListingRow({ listing }: OwnerListingRowProps) {
  const { t } = useTranslation('myListings');
  const cardFacts = useCardFacts();
  const meta = LISTING_STATUS_META[listing.status];

  return (
    <article className="flex items-center gap-3 p-3">
      {listing.photo_path ? (
        <img
          src={getListingThumbUrl(listing.photo_path)}
          alt=""
          loading="lazy"
          className="h-18 w-24 shrink-0 rounded-thumb bg-muted object-cover"
        />
      ) : (
        <span aria-hidden className="h-18 w-24 shrink-0 rounded-thumb bg-muted" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="truncate text-body-sm font-bold">
          {listing.status === 'approved' ? (
            <Link
              to="/listings/$listingId"
              params={{ listingId: listing.id }}
              className="rounded-sm hover:underline focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
            >
              {listing.title}
            </Link>
          ) : (
            listing.title
          )}
        </h3>
        <span className="truncate text-small text-muted-foreground">
          {[cardFacts(listing.rooms, listing.area_m2), listing.city].filter(Boolean).join(' · ')}
        </span>
        <ListingPriceLabel
          price={formatPrice(listing.price, toCurrency(listing.currency))}
          isRent={listing.transaction === 'rent'}
          look="card"
        />
      </div>
      <span className="shrink-0">
        <StatusPill tone={meta.tone} icon={meta.icon} label={t(`status.${listing.status}`)} />
      </span>
    </article>
  );
}
