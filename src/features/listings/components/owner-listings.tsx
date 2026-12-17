import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/feedback/status-pill';
import { EmptyState } from '@/components/layout/empty-state';
import { LoadMoreButton } from '@/components/layout/load-more-button';
import { ListingCard } from '@/components/property/listing-card';
import { Skeleton } from '@/components/ui/skeleton';
import { BELOW_MD_QUERY, TABLET_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import type { OwnerListing } from '../api/listings.api';
import { listingQueries } from '../api/listings.queries';
import { getListingMediumUrl, getListingThumbUrl } from '../api/listings.storage';
import { useOwnerListingView } from '../hooks/use-owner-listing-view';
import { ListingPriceLabel } from './listing-price-label';

const GRID_CLASS = 'grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4';

const ROW_CLASS =
  'scrollbar-none flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-1';

const LIST_CLASS =
  'flex max-h-88 flex-col divide-y divide-border-subtle overflow-y-auto overscroll-y-contain rounded-lg border border-border-subtle bg-card';

const SENTINEL_MARGIN = '120px';

type OwnerListingsProps = {
  ownerId: string;
};

export function OwnerListings({ ownerId }: OwnerListingsProps) {
  const { t } = useTranslation('listings');
  const listings = useInfiniteQuery(listingQueries.owner(ownerId));
  const items = listings.data?.pages.flatMap((page) => page.items) ?? [];
  const isPhone = useMediaQuery(BELOW_MD_QUERY);
  const isTablet = useMediaQuery(TABLET_QUERY);
  const view = useOwnerListingView();

  const loadMore = () => {
    if (listings.hasNextPage && !listings.isFetchingNextPage) {
      void listings.fetchNextPage({ cancelRefetch: false });
    }
  };

  const loadMoreButton = (
    <LoadMoreButton
      label={t(listings.isFetchNextPageError ? 'owner.retry' : 'owner.more')}
      isLoading={listings.isFetchingNextPage}
      onLoadMore={loadMore}
      variant="ghost"
      size="sm"
    />
  );

  const observeEnd = (node: HTMLLIElement | null) => {
    if (!node || listings.isFetchNextPageError || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadMore();
        }
      },
      { root: node.parentElement, rootMargin: SENTINEL_MARGIN },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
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
      <ul className={LIST_CLASS}>
        {items.map((listing) => (
          <li key={listing.id}>
            <OwnerListingRow listing={listing} view={view(listing)} />
          </li>
        ))}
        {listings.hasNextPage ? (
          <li ref={observeEnd} className="flex justify-center p-3">
            {loadMoreButton}
          </li>
        ) : null}
      </ul>
    );
  }

  if (isPhone) {
    return (
      <ul className={ROW_CLASS}>
        {items.map((listing) => (
          <li key={listing.id} className="flex w-4/5 shrink-0 snap-start">
            <OwnerListingCard listing={listing} view={view(listing)} />
          </li>
        ))}
        {listings.hasNextPage ? (
          <li ref={observeEnd} className="flex shrink-0 items-center px-2">
            {loadMoreButton}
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
            <OwnerListingCard listing={listing} view={view(listing)} />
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

type OwnerListingView = ReturnType<ReturnType<typeof useOwnerListingView>>;

type OwnerListingItemProps = {
  listing: OwnerListing;
  view: OwnerListingView;
};

function OwnerListingCard({ listing, view }: OwnerListingItemProps) {
  return (
    <ListingCard
      layout="stacked"
      photoUrl={listing.photo_path ? getListingMediumUrl(listing.photo_path) : undefined}
      title={
        view.isPublished ? (
          <Link to="/listings/$listingId" params={{ listingId: listing.id }}>
            {listing.title}
          </Link>
        ) : (
          listing.title
        )
      }
      price={<ListingPriceLabel price={view.price} isRent={view.isRent} look="stacked" />}
      facts={view.facts}
      location={listing.city}
      status={<StatusPill {...view.status} />}
    />
  );
}

function OwnerListingRow({ listing, view }: OwnerListingItemProps) {
  const { t } = useTranslation('listings');

  return (
    <article className="flex items-center gap-3 p-3">
      {listing.photo_path ? (
        <img
          src={getListingThumbUrl(listing.photo_path)}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-18 w-24 shrink-0 rounded-thumb bg-muted object-cover"
        />
      ) : (
        <span aria-hidden className="h-18 w-24 shrink-0 rounded-thumb bg-muted" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="truncate text-body-sm font-bold">
          {view.isPublished ? (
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
          {view.facts
            ? t('owner.rowMeta', { facts: view.facts, city: listing.city })
            : listing.city}
        </span>
        <ListingPriceLabel price={view.price} isRent={view.isRent} look="card" />
      </div>
      <span className="shrink-0">
        <StatusPill {...view.status} />
      </span>
    </article>
  );
}
