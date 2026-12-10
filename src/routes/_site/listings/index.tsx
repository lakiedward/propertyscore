import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { DEFAULT_TRANSACTION } from '@/config/home-search';
import {
  DEFAULT_EXPLORER_SORT,
  EXPLORER_CITY_IDS,
  EXPLORER_SORTS,
  EXPLORER_VIEWS,
  isExplorerPriceCap,
} from '@/config/listings-explorer';
import { preloadMapCanvas } from '@/components/map/load-map-canvas';
import {
  cityListArea,
  ListingsExplorerPage,
  listingQueries,
  listingTileUrl,
  useExplorerNavigation,
  warmFavoriteIds,
  warmFirstListingTiles,
} from '@/features/listings';
import { BELOW_W760_QUERY } from '@/hooks/use-media-query';
import { i18n, loadFeatureNamespaces } from '@/i18n/i18n';
import { pageTitle } from '@/i18n/page-title';
import { layoutViewport } from '@/lib/viewport';
import { Constants } from '@/lib/supabase/database.types';

const listingsSearchSchema = z
  .object({
    transaction: z.enum(Constants.public.Enums.listing_transaction).optional().catch(undefined),
    city: z.enum(EXPLORER_CITY_IDS).optional().catch(undefined),
    price: z.coerce.number().int().positive().optional().catch(undefined),
    sort: z.enum(EXPLORER_SORTS).optional().catch(undefined),
    view: z.enum(EXPLORER_VIEWS).optional().catch(undefined),
  })
  .transform((search) => ({
    ...search,
    price: isExplorerPriceCap(search.transaction ?? DEFAULT_TRANSACTION, search.price)
      ? search.price
      : undefined,
  }));

export const Route = createFileRoute('/_site/listings/')({
  validateSearch: listingsSearchSchema,
  loaderDeps: ({ search }) => ({
    transaction: search.transaction ?? DEFAULT_TRANSACTION,
    maxPrice: search.price,
    sort: search.sort ?? DEFAULT_EXPLORER_SORT,
    cityId: search.city,
    isMapView: search.view === 'map',
  }),
  beforeLoad: () => loadFeatureNamespaces(['listings']),
  loader: ({ context, deps: { isMapView, cityId, ...deps }, cause }) => {
    const isPhone = window.matchMedia(BELOW_W760_QUERY).matches;
    const showsMap = isMapView || !isPhone;
    if (showsMap) {
      preloadMapCanvas();
    }
    void context.queryClient
      .infiniteQuery(
        listingQueries.explorer({
          ...deps,
          bounds: isPhone ? cityListArea(cityId, layoutViewport()) : undefined,
        }),
      )
      .catch(() => undefined);
    if (showsMap && cause !== 'stay') {
      warmFirstListingTiles(listingTileUrl(deps), window);
    }
    void context.queryClient
      .query(listingQueries.mapSummary({ transaction: deps.transaction, maxPrice: deps.maxPrice }))
      .catch(() => undefined);
    void context.queryClient.query(listingQueries.romaniaRegions()).catch(() => undefined);
    warmFavoriteIds(context.queryClient, context.auth);
  },
  head: () => ({ meta: [{ title: pageTitle(i18n.t('listings:explore.pageTitle')) }] }),
  component: ListingsRoute,
});

function ListingsRoute() {
  const explorer = useExplorerNavigation();

  return <ListingsExplorerPage {...explorer} />;
}
