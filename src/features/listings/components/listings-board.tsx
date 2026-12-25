import { usePublicBadges } from '../api/use-public-badges';
import { ListingBadges } from './listing-badges';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { LazyMapCanvas } from '@/components/map/lazy-map-canvas';
import type { MapFocus } from '@/components/map/map-canvas';
import type { LngLat } from '@/components/map/map.config';
import { boundsOf } from '@/components/map/map.utils';
import { MapPin } from '@/components/map/map-pin';
import { PillLink } from '@/components/navigation/pill-link';
import { StickyTabBar } from '@/components/navigation/sticky-tab-bar';
import { ListingCard } from '@/components/property/listing-card';
import { Price } from '@/components/property/price';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BELOW_SM_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useTrustLabel } from '@/hooks/use-trust-label';
import { formatNumber, formatPrice, toCurrency } from '@/i18n/format';
import { preferredScrollBehavior } from '@/lib/scroll';
import { LISTINGS_PREVIEW_LIMIT, listingQueries } from '../api/listings.queries';
import { getListingThumbUrl } from '../api/listings.storage';
import type { Listing, ListingTransaction } from '../listing.types';
import { toTrustKind } from '../listing.utils';
import { TransactionSwitch } from './transaction-switch';

const TIMISOARA_CENTER: LngLat = [21.2303, 45.7546];

type ListingsBoardProps = {
  transaction: ListingTransaction;
  onTransactionChange: (transaction: ListingTransaction) => void;
};

export function ListingsBoard({ transaction, onTransactionChange }: ListingsBoardProps) {
  const { t } = useTranslation(['listings', 'common']);
  const trustLabel = useTrustLabel();
  const query = useQuery(listingQueries.list({ transaction, limit: LISTINGS_PREVIEW_LIMIT }));
  const [selectedId, setSelectedId] = useState<string>();
  const [hoveredId, setHoveredId] = useState<string>();
  const [focus, setFocus] = useState<MapFocus>();
  const cardRefs = useRef(new Map<string, HTMLButtonElement>());
  const mapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const isNarrow = useMediaQuery(BELOW_SM_QUERY);

  const listings = query.data?.items ?? [];
  const badges = usePublicBadges(listings.map((item) => item.id));
  const items = listings.map((item) => ({
    ...item,
    has_smart_check: badges?.[item.id] ?? item.has_smart_check,
  }));
  const activeId = items.some((item) => item.id === selectedId) ? selectedId : items[0]?.id;
  const firstItem = items[0];
  const hasError = query.isError && !query.data;

  const handleTransactionChange = (next: ListingTransaction) => {
    setSelectedId(undefined);
    setFocus(undefined);
    onTransactionChange(next);
    listRef.current?.scrollTo({ top: 0 });
    if (isNarrow) {
      mapRef.current?.scrollIntoView({ block: 'start' });
    }
  };

  const handleCardSelect = (listing: Listing) => {
    setSelectedId(listing.id);
    setFocus((previous) => ({
      position: [listing.longitude, listing.latitude],
      requestId: (previous?.requestId ?? 0) + 1,
    }));
    if (isNarrow) {
      mapRef.current?.scrollIntoView({ block: 'nearest' });
    }
  };

  const handlePinSelect = (listing: Listing) => {
    setSelectedId(listing.id);
    const card = cardRefs.current.get(listing.id);
    const list = listRef.current;
    if (!card || !list) {
      return;
    }
    if (isNarrow) {
      const offset = card.getBoundingClientRect().top - list.getBoundingClientRect().top;
      list.scrollTo({ top: list.scrollTop + offset, behavior: preferredScrollBehavior() });
      return;
    }
    card.scrollIntoView({ block: 'nearest', behavior: preferredScrollBehavior() });
  };

  const describe = (listing: Listing) => {
    const currency = toCurrency(listing.currency);
    const price = formatPrice(listing.price, currency);
    const badge = [
      listing.verification === 'physical' ? trustLabel('physical') : null,
      listing.has_smart_check ? trustLabel('online') : null,
    ]
      .filter(Boolean)
      .map((text) => `, ${text}`)
      .join('');
    return {
      currency,
      price,
      label: t('card.label', {
        title: listing.title,
        price: listing.transaction === 'rent' ? t('common:price.perMonth', { price }) : price,
        badge,
      }),
    };
  };

  return (
    <div className="mt-2 flex flex-col sm:grid sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-x-5 sm:rounded-2xl sm:bg-card sm:p-3.5 sm:shadow-bundle">
      <StickyTabBar className="mb-3.5 border-b border-border-subtle sm:mt-1 sm:ml-1 sm:border-0">
        <TransactionSwitch variant="tabs" value={transaction} onChange={handleTransactionChange} />
      </StickyTabBar>
      <p
        className="sr-only text-small text-muted-foreground sm:not-sr-only sm:mt-1 sm:mb-3.5"
        aria-live="polite"
      >
        {query.data && firstItem
          ? t(`board.count.${transaction}`, { count: query.data.total, city: firstItem.city })
          : null}
      </p>

      <div className="sm:col-span-3">
        {hasError ? (
          <EmptyState
            kind="error"
            title={t('board.error.title')}
            description={t('board.error.description')}
            action={
              <Button variant="outline" onClick={() => void query.refetch()}>
                {t('common:actions.retry')}
              </Button>
            }
          />
        ) : query.data && items.length === 0 ? (
          <EmptyState title={t('board.empty.title')} description={t('board.empty.description')} />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 lg:h-140 lg:grid-cols-[1.45fr_1fr]">
            <div
              ref={mapRef}
              className="relative page-gutter-bleed h-95 scroll-mt-21 overflow-hidden sm:mx-0 sm:scroll-mt-0 sm:rounded-xl lg:h-full"
            >
              <LazyMapCanvas
                label={t('board.mapLabel')}
                center={TIMISOARA_CENTER}
                zoom={14}
                bounds={boundsOf(items.map((item) => [item.longitude, item.latitude]))}
                focus={focus}
                fallbackClassName="size-full sm:rounded-xl"
                errorFallback={
                  <Alert className="h-full">
                    <AlertDescription>{t('board.mapError')}</AlertDescription>
                  </Alert>
                }
                className="size-full"
                hasCooperativeGestures={isNarrow}
                markers={items.map((listing) => {
                  const { currency, label } = describe(listing);
                  return {
                    id: listing.id,
                    position: [listing.longitude, listing.latitude],
                    node: (
                      <MapPin
                        kind={toTrustKind(listing.verification)}
                        hasSmartCheck={listing.has_smart_check}
                        label={formatPrice(listing.price, currency)}
                        accessibleName={label}
                        isSelected={listing.id === activeId}
                        isActive={listing.id === activeId || listing.id === hoveredId}
                        onSelect={() => {
                          handlePinSelect(listing);
                        }}
                      />
                    ),
                  };
                })}
              />
            </div>
            <ul
              ref={listRef}
              aria-label={t('board.listLabel')}
              aria-busy={query.isPending}
              className="flex max-h-93 flex-col gap-2 overflow-y-auto overscroll-y-contain sm:max-h-105 sm:gap-2.5 sm:overscroll-y-auto lg:max-h-none"
            >
              {query.isPending
                ? Array.from({ length: LISTINGS_PREVIEW_LIMIT }, (_, index) => (
                    <li key={index}>
                      <Skeleton className="h-28 w-full rounded-xl" />
                    </li>
                  ))
                : items.map((listing) => {
                    const { currency, label } = describe(listing);
                    return (
                      <li key={listing.id}>
                        <ListingCard
                          ref={(element) => {
                            if (element) {
                              cardRefs.current.set(listing.id, element);
                            } else {
                              cardRefs.current.delete(listing.id);
                            }
                          }}
                          photoUrl={
                            listing.photo_path ? getListingThumbUrl(listing.photo_path) : undefined
                          }
                          title={listing.title}
                          accessibleName={label}
                          price={
                            <Price
                              amount={listing.price}
                              currency={currency}
                              period={listing.transaction === 'rent' ? 'month' : undefined}
                              size="sm"
                              className="text-body tracking-snug-title text-brand sm:text-lg"
                            />
                          }
                          meta={t('card.meta', {
                            type: t(`common:listingDetails.propertyType.${listing.property_type}`),
                            street: listing.street_label ?? listing.city,
                            count: listing.rooms,
                            area: formatNumber(listing.area_m2),
                          })}
                          badge={<ListingBadges listing={listing} />}
                          isSelected={listing.id === activeId}
                          onSelect={() => {
                            handleCardSelect(listing);
                          }}
                          onHoverChange={(isHovered) => {
                            setHoveredId(isHovered ? listing.id : undefined);
                          }}
                        />
                      </li>
                    );
                  })}
            </ul>
          </div>
        )}
      </div>
      <PillLink
        to="/listings"
        search={{ transaction }}
        tone="forestTextFromSm"
        size="textFromSm"
        className="mx-auto mt-5 shrink-0 whitespace-nowrap sm:col-start-3 sm:row-start-1 sm:mt-1 sm:mr-1 sm:mb-3.5 sm:ml-auto"
      >
        {t('board.viewAll')}
      </PillLink>
    </div>
  );
}
