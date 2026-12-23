import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ListIcon, MapIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import bandImage from '@/assets/home/hero-living-800.webp';
import { LazyMapCanvas } from '@/components/map/lazy-map-canvas';
import type {
  MapCanvasController,
  MapFocus,
  MapMarkerItem,
  MapRegions,
  MapViewport,
} from '@/components/map/map-canvas';
import { MapPin } from '@/components/map/map-pin';
import { boundsOfPolygons, centerOf } from '@/components/map/map.utils';
import type { MapListingTiles, MapTilePin } from '@/components/map/use-map-listing-tiles';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  DEFAULT_EXPLORER_SORT,
  EXPLORER_CITIES,
  EXPLORER_MAP_LAYOUT,
  ROMANIA_BOUNDS,
  ROMANIA_CENTER,
  ROMANIA_ZOOM,
  type ExplorerCityId,
  type ExplorerView,
} from '@/config/listings-explorer';
import { BELOW_W760_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { formatNumber, formatPrice, formatPriceInThousands, toCurrency } from '@/i18n/format';
import { preferredScrollBehavior } from '@/lib/scroll';
import { cn } from '@/lib/utils';
import { layoutViewport } from '@/lib/viewport';
import { listingQueries } from '../api/listings.queries';
import { getListingMediumUrl } from '../api/listings.storage';
import { LISTING_TILE_HEADERS, listingTileUrl } from '../api/listings.tiles';
import { useDebouncedBounds } from '../hooks/use-debounced-bounds';
import { useFullScreen } from '../hooks/use-full-screen';
import type {
  ListingFilterValues,
  ListingsExplorerSearch,
  ListingsExplorerSearchPatch,
  ListingTransaction,
} from '../listing.types';
import {
  activeFilterCount,
  cityListArea,
  DEFAULT_LISTING_FILTERS,
  toMapRegions,
  toTilePin,
} from '../listing.utils';
import { readRememberedMapView, rememberMapView } from '../map-view.utils';
import { usePublicProducts } from '../api/use-public-badges';
import { ListingFilterFields } from './listing-filter-fields';
import {
  ListingMapPopup,
  type ListingMapPopupContent as MapPopupContent,
} from './listing-map-popup';
import { ListingMapSheet } from './listing-map-sheet';
import {
  ListingsExplorerList,
  type ExplorerEmptyKind,
  type ExplorerListing,
} from './listings-explorer-list';
import { ListingsMapControls } from './listings-map-controls';
import { ListingsFilterDialog } from './listings-filter-dialog';
import { ListingsMapFilters } from './listings-map-filters';
import { ShownCountPill } from './shown-count-pill';

const SHOW_ON_MAP_ZOOM = 16;

const PRICE_STEP = { sale: 1000, rent: 1 } as const satisfies Record<ListingTransaction, number>;

type HighlightedListing = MapTilePin & { content?: ExplorerListing };

type ListingsExplorerPageProps = {
  search: ListingsExplorerSearch;
  onSearchChange: (patch: ListingsExplorerSearchPatch) => void;
  onViewChange: (view: ExplorerView) => void;
};

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function cityFocus(cityId: ExplorerCityId | undefined, requestId: number): MapFocus | undefined {
  const city = EXPLORER_CITIES.find((candidate) => candidate.id === cityId);
  return city ? { position: city.position, zoom: city.zoom, requestId } : undefined;
}

export function ListingsExplorerPage({
  search,
  onSearchChange,
  onViewChange,
}: ListingsExplorerPageProps) {
  const { t, i18n } = useTranslation(['listings', 'common']);
  const queryClient = useQueryClient();
  const { transaction, city: cityId, maxPrice, sort, view } = search;
  const summary = useQuery({
    ...listingQueries.mapSummary({ transaction, maxPrice }),
    placeholderData: keepPreviousData,
  });
  const regions = useQuery(listingQueries.romaniaRegions());
  const isNarrow = useMediaQuery(BELOW_W760_QUERY);
  const { bounds, handleViewportChange } = useDebouncedBounds();
  const [isInView, setIsInView] = useState(true);
  const [hasMapError, setHasMapError] = useState(false);
  const [selected, setSelected] = useState<HighlightedListing>();
  const [hovered, setHovered] = useState<HighlightedListing>();
  const [shownView, setShownView] = useState(view);
  if (view !== shownView) {
    setShownView(view);
    if (view !== 'map') {
      setSelected(undefined);
      setHovered(undefined);
    }
  }
  const selectedCard = useQuery({
    ...listingQueries.mapCard(selected?.id ?? ''),
    enabled: selected !== undefined && selected.content === undefined,
  });
  const [focus, setFocus] = useState<MapFocus | undefined>(() =>
    view === 'map' && isNarrow
      ? (readRememberedMapView(cityId, 1) ?? cityFocus(cityId, 1))
      : cityFocus(cityId, 1),
  );
  const [isDesktopFullScreen, setIsDesktopFullScreen] = useState(false);
  const [isFilterDialogOpen, setIsFilterDialogOpen] = useState(false);
  if (isFilterDialogOpen && !isNarrow) {
    setIsFilterDialogOpen(false);
  }
  const mapRef = useRef<MapCanvasController>(null);
  const listAreaRef = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const mapAreaRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const isFullScreen = isNarrow ? view === 'map' : isDesktopFullScreen;
  const showsMap = !isNarrow || view === 'map';
  const city = EXPLORER_CITIES.find((candidate) => candidate.id === cityId);

  const tracksMapArea = !isNarrow && isInView && !hasMapError;
  const cityArea = isNarrow ? cityListArea(cityId, layoutViewport()) : undefined;
  const cards = useInfiniteQuery({
    ...listingQueries.explorer({
      transaction,
      bounds: tracksMapArea ? bounds : cityArea,
      maxPrice,
      sort,
    }),
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);

  const [pinIds, setPinIds] = useState('');
  const visiblePins = showsMap && pinIds ? pinIds.split('|') : [];
  const products = usePublicProducts([
    ...visiblePins,
    ...(hovered ? [hovered.id] : []),
    ...(selected ? [selected.id] : []),
    ...(cards.data?.pages.flatMap((page) => page.items.map((item) => item.id)) ?? []),
  ]);
  const badges = products?.smart;
  const withProducts = <
    T extends {
      id: string;
      has_smart_check: boolean;
      verification: MapPopupContent['verification'];
    },
  >(
    item: T,
  ): T => {
    const physical = products?.physical[item.id];
    if (!products || physical === undefined) return item;
    return {
      ...item,
      has_smart_check: products.smart[item.id] ?? item.has_smart_check,
      verification: physical
        ? 'physical'
        : item.verification === 'physical'
          ? 'none'
          : item.verification,
    };
  };
  const language = i18n.language;
  const shownCount = summary.data?.total;
  const filterValues: ListingFilterValues = { transaction, cityId, maxPrice };
  const canReset = activeFilterCount(filterValues) > 0;

  const pinLabel = (price: number, currency: string) =>
    transaction === 'sale'
      ? formatPriceInThousands(price, toCurrency(currency), language)
      : formatPrice(price, toCurrency(currency), language);
  const fullPrice = (price: number, currency: string) =>
    formatPrice(price, toCurrency(currency), language);
  const addressOf = (street: string, town: string) => t('explore.address', { street, city: town });
  const popupContentOf = (listing: {
    id: string;
    photo_path: string | null;
    title: string;
    street_label: string;
    city: string;
    price: number;
    currency: string;
    has_smart_check: boolean;
    verification: MapPopupContent['verification'];
  }): MapPopupContent => ({
    id: listing.id,
    photoUrl: listing.photo_path ? getListingMediumUrl(listing.photo_path) : undefined,
    title: listing.title,
    address: addressOf(listing.street_label, listing.city),
    price: fullPrice(listing.price, listing.currency),
    has_smart_check: listing.has_smart_check,
    verification: listing.verification,
  });
  const content =
    selected?.content ??
    (selectedCard.data && selectedCard.data.id === selected?.id ? selectedCard.data : undefined);
  const selectedContent = content && withProducts(popupContentOf(content));
  const clearSelection = () => {
    setSelected(undefined);
  };

  const showRomania = () => {
    if (cityId !== undefined) {
      onSearchChange({ city: undefined });
    }
    mapRef.current?.fitBounds(ROMANIA_BOUNDS);
  };

  const moveMapToCity = (nextCityId: ExplorerCityId | undefined) => {
    const next = cityFocus(nextCityId, (focus?.requestId ?? 0) + 1);
    if (next) {
      setFocus(next);
    } else {
      mapRef.current?.fitBounds(ROMANIA_BOUNDS);
    }
  };

  const applyFilters = (patch: ListingsExplorerSearchPatch) => {
    setSelected(undefined);
    setHovered(undefined);
    onSearchChange(patch);
    if ('city' in patch && patch.city !== cityId) {
      moveMapToCity(patch.city);
    }
  };

  const flyToCity = (nextCityId: ExplorerCityId | undefined) => {
    if (nextCityId === cityId) {
      moveMapToCity(nextCityId);
    }
    applyFilters({ city: nextCityId });
  };

  const handleRegionSelect = (regionId: string) => {
    const regionCity = EXPLORER_CITIES.find((candidate) => candidate.regionId === regionId);
    if (regionCity) {
      flyToCity(regionCity.id);
      return;
    }
    const region = regions.data?.regions.find((candidate) => candidate.id === regionId);
    const regionBounds = region ? boundsOfPolygons(region.coordinates) : undefined;
    if (regionBounds) {
      mapRef.current?.fitBounds(regionBounds);
    }
  };

  const handleReset = () => {
    setIsInView(true);
    applyFilters({
      transaction: DEFAULT_LISTING_FILTERS.transaction,
      city: DEFAULT_LISTING_FILTERS.cityId,
      maxPrice: DEFAULT_LISTING_FILTERS.maxPrice,
      sort: DEFAULT_EXPLORER_SORT,
    });
    mapRef.current?.fitBounds(ROMANIA_BOUNDS);
  };

  const handleCardSelect = (listing: ExplorerListing) => {
    if (isNarrow) {
      onViewChange('map');
    } else if (!isFullScreen) {
      mapAreaRef.current?.scrollIntoView({
        block: 'end',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    }
    setSelected({ ...toTilePin(listing), content: listing });
    setFocus((previous) => ({
      position: [listing.longitude, listing.latitude],
      zoom: SHOW_ON_MAP_ZOOM,
      requestId: (previous?.requestId ?? 0) + 1,
    }));
  };

  const handleCardHover = (id: string | undefined) => {
    const listing = cards.data?.pages
      .flatMap((page) => page.items)
      .find((candidate) => candidate.id === id);
    setHovered(listing ? toTilePin(listing) : undefined);
  };

  const handlePinHover = (pin: MapTilePin | undefined) => {
    setHovered(pin);
    if (pin) {
      void queryClient.query(listingQueries.mapCard(pin.id)).catch(() => undefined);
    }
  };

  const toggleDesktopFullScreen = () => {
    setSelected(undefined);
    setIsDesktopFullScreen((current) => !current);
  };

  const openMapView = () => {
    setFocus((previous) => cityFocus(cityId, (previous?.requestId ?? 0) + 1));
    onViewChange('map');
  };

  const closeMapView = () => {
    setSelected(undefined);
    onViewChange('list');
  };

  useFullScreen(isFullScreen, isNarrow ? closeMapView : toggleDesktopFullScreen);

  const handleMapViewportChange = (viewport: MapViewport) => {
    handleViewportChange(viewport);
    if (isNarrow) {
      rememberMapView(cityId, centerOf(viewport.bounds), viewport.zoom);
    }
  };

  const handleFiltersApply = (next: ListingFilterValues) => {
    applyFilters({ transaction: next.transaction, city: next.cityId, maxPrice: next.maxPrice });
  };

  const filterFieldProps = {
    transaction,
    cityId,
    maxPrice,
    canReset,
    onTransactionChange: (next: ListingTransaction) => {
      applyFilters({ transaction: next, maxPrice: undefined });
    },
    onCityChange: flyToCity,
    onMaxPriceChange: (next: number | undefined) => {
      applyFilters({ maxPrice: next });
    },
    onReset: handleReset,
  };

  const mapRegions: MapRegions | undefined = regions.data
    ? {
        ...toMapRegions({
          shapes: regions.data,
          counties: summary.data?.counties ?? [],
          selectedId: city?.regionId,
          labelOf: (region, count) =>
            region.id === 'bucuresti'
              ? t('explore.region.bucharest', { count })
              : t('explore.region.county', { name: region.name, count }),
        }),
        onSelect: handleRegionSelect,
      }
    : undefined;

  const highlightMarker = (
    listing: HighlightedListing,
    state: 'hovered' | 'selected',
  ): MapMarkerItem => ({
    id: `${state}-${listing.id}`,
    position: listing.position,
    ...(isNarrow && state === 'selected' && sheet ? { above: sheet } : {}),
    anchor: 'bottom',
    isRaised: true,
    node: (
      <MapPin
        kind="brand"
        shape="tag"
        hasPhysical={products?.physical[listing.id] ?? listing.content?.verification === 'physical'}
        hasSmartCheck={badges?.[listing.id] ?? listing.hasSmartCheck}
        label={pinLabel(listing.price, listing.currency)}
        accessibleName={fullPrice(listing.price, listing.currency)}
        isActive={state === 'hovered'}
        isSelected={state === 'selected'}
      />
    ),
  });

  const highlightMarkers: MapMarkerItem[] = [
    ...(hovered && hovered.id !== selected?.id ? [highlightMarker(hovered, 'hovered')] : []),
    ...(selected ? [highlightMarker(selected, 'selected')] : []),
  ];

  const popupMarkers: MapMarkerItem[] =
    selected && !isNarrow
      ? [
          {
            id: `popup-${selected.id}-${focus?.requestId}`,
            below: filtersRef,
            position: selected.position,
            anchor: 'bottom',
            isRaised: true,
            node: (
              <div className="pb-11">
                <ListingMapPopup
                  variant="popup"
                  listing={selectedContent}
                  isRent={transaction === 'rent'}
                  onClose={clearSelection}
                />
              </div>
            ),
          },
        ]
      : [];

  const listingTiles: MapListingTiles = {
    url: listingTileUrl({ transaction, maxPrice }),
    headers: LISTING_TILE_HEADERS,
    onVisiblePins: setPinIds,
    badges,
    physical: products?.physical,
    labelKey: `${language}-${transaction}`,
    priceStep: PRICE_STEP[transaction],
    pinLabel,
    bubbleLabel: formatNumber,
    hiddenIds: [hovered?.id, selected?.id].filter((id) => id !== undefined),
    onPinHover: handlePinHover,
    onPinSelect: (pin) => {
      setSelected(pin);
    },
  };

  const emptyKind: ExplorerEmptyKind =
    shownCount === 0 && maxPrice === undefined
      ? 'none'
      : tracksMapArea && shownCount !== undefined && shownCount > 0
        ? 'outside'
        : 'filters';

  const title = t(`explore.title.${transaction}`);

  return (
    <div className="pb-24">
      {isNarrow ? (
        <section
          aria-labelledby={titleId}
          className="relative isolate overflow-hidden bg-surface-inverse pt-10 pb-16"
        >
          <img
            src={bandImage}
            alt=""
            width={800}
            height={450}
            fetchPriority={view === 'map' ? 'low' : 'high'}
            className="absolute inset-0 -z-10 size-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-linear-to-b from-primary/65 via-primary/45 to-primary/70"
          />
          <div className="page-wrap flex flex-col gap-6">
            <h1
              id={titleId}
              className="text-center text-title-sm leading-tight font-title tracking-title text-on-inverse"
            >
              {title}
            </h1>
            <div className="rounded-lg border border-card bg-card p-3 shadow-card-soft">
              <ListingFilterFields layout="stack" {...filterFieldProps} />
            </div>
          </div>
        </section>
      ) : (
        <h1 className="sr-only">{title}</h1>
      )}
      {showsMap ? (
        <div
          ref={mapAreaRef}
          className={cn(
            'overflow-hidden bg-map-water',
            isFullScreen
              ? 'fixed inset-0 z-200 h-dvh'
              : 'relative h-[calc(100dvh-var(--header-height)-1px)] min-h-120 border-b border-map-edge',
          )}
        >
          <LazyMapCanvas
            ref={mapRef}
            label={t('explore.mapLabel')}
            center={ROMANIA_CENTER}
            zoom={ROMANIA_ZOOM}
            bounds={ROMANIA_BOUNDS}
            boundsPadding={EXPLORER_MAP_LAYOUT.boundsPadding}
            focus={focus}
            markers={[...highlightMarkers, ...popupMarkers]}
            regions={mapRegions}
            hidesPointsOfInterest
            isScrollZoomEnabled
            hasCooperativeGestures={!isFullScreen}
            hasNavigationControl={false}
            onViewportChange={handleMapViewportChange}
            listingTiles={listingTiles}
            className="absolute inset-0 rounded-none bg-map-water"
            fallbackClassName="absolute inset-0 rounded-none"
            onError={() => {
              setHasMapError(true);
            }}
            errorFallback={
              <Alert className="absolute inset-x-4 top-1/2 z-10 -translate-y-1/2">
                <AlertDescription>{t('explore.mapError')}</AlertDescription>
              </Alert>
            }
          />
          {isNarrow ? (
            <div className="absolute top-3.5 right-3.5 left-3.5 z-10 flex items-center justify-between gap-2">
              <ListingsFilterDialog
                isOpen={isFilterDialogOpen}
                onOpenChange={setIsFilterDialogOpen}
                values={filterValues}
                onApply={handleFiltersApply}
              />
              <ShownCountPill count={shownCount} />
            </div>
          ) : (
            <ListingsMapFilters ref={filtersRef} shownCount={shownCount} {...filterFieldProps} />
          )}
          <ListingsMapControls
            isFullScreen={isFullScreen}
            canToggleFullScreen={!isNarrow}
            onFullScreenToggle={toggleDesktopFullScreen}
            onShowRomania={showRomania}
            onZoomIn={() => mapRef.current?.zoomIn()}
            onZoomOut={() => mapRef.current?.zoomOut()}
            onScrollToList={
              isNarrow || isFullScreen
                ? undefined
                : () => {
                    listAreaRef.current?.scrollIntoView({
                      behavior: preferredScrollBehavior(),
                      block: 'start',
                    });
                  }
            }
          />
        </div>
      ) : null}
      <div ref={listAreaRef} className="page-wrap flex flex-col pt-16 w760:pt-7">
        <ListingsExplorerList
          transaction={transaction}
          data={
            cards.data && badges
              ? {
                  ...cards.data,
                  pages: cards.data.pages.map((page) => ({
                    ...page,
                    items: page.items.map(withProducts),
                  })),
                }
              : cards.data
          }
          allCount={shownCount}
          isInView={tracksMapArea}
          canFilterByMap={!isNarrow}
          cityName={isNarrow ? city?.name : undefined}
          isLoading={!cards.data && !cards.isError}
          hasError={(cards.isError && !cards.data) || (summary.isError && !summary.data)}
          emptyKind={emptyKind}
          hasNextPage={cards.hasNextPage}
          isFetchingNextPage={cards.isFetchingNextPage}
          sort={sort}
          activeId={selected?.id}
          onInViewChange={setIsInView}
          onSortChange={(next) => {
            onSearchChange({ sort: next });
          }}
          onLoadMore={() => void cards.fetchNextPage()}
          onRetry={() => {
            void summary.refetch();
            void cards.refetch();
          }}
          onEmptyAction={() => {
            if (emptyKind === 'outside') {
              showRomania();
            } else {
              handleReset();
            }
          }}
          onSelect={handleCardSelect}
          onHoverChange={handleCardHover}
        />
        <p className="mt-10 max-w-162.5 text-meta leading-copy text-muted-foreground">
          {t('explore.mapNote')}
        </p>
      </div>
      <ListingMapSheet
        ref={setSheet}
        label={t('explore.popup.label')}
        isOpen={selected !== undefined && isNarrow}
        onClose={clearSelection}
      >
        <ListingMapPopup
          variant="sheet"
          listing={selectedContent}
          isRent={transaction === 'rent'}
          onClose={clearSelection}
        />
      </ListingMapSheet>
      <Button
        shape="pill"
        onClick={!isNarrow ? toggleDesktopFullScreen : view === 'map' ? closeMapView : openMapView}
        className="fixed bottom-4.5 left-1/2 z-210 hidden h-12 -translate-x-1/2 px-5 text-small font-action shadow-map-toggle max-w760:inline-flex"
      >
        {isFullScreen ? (
          <ListIcon aria-hidden className="size-5" />
        ) : (
          <MapIcon aria-hidden className="size-5" />
        )}
        {isFullScreen ? t('explore.showList') : t('explore.showMap')}
      </Button>
    </div>
  );
}
