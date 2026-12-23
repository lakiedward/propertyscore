import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import { LISTING_DETAIL_SELECT } from '@/config/listing-details';
import { EXPLORER_PRICE_CAP_CURRENCY, type ExplorerSort } from '@/config/listings-explorer';
import type { ExplorerListingFilters, ListingFilters, ListingTransaction } from '../listing.types';

const LISTING_COLUMNS =
  'id, property_type, transaction, title, street_label, city, rooms, area_m2, price, currency, latitude, longitude, verification, has_smart_check, photo_path' as const;

const MAP_CARD_COLUMNS =
  'id, title, price, currency, latitude, longitude, street_label, city, verification, has_smart_check, photo_path' as const;

const DETAIL_COLUMNS =
  `id, transaction, title, city, rooms, area_m2, price, currency, floor, building_floors, year_built, description, published_at, photo_path, ${LISTING_DETAIL_SELECT}, photos:listing_photos(id, path, position)` as const;

const PUBLIC_ADDRESS_COLUMNS = 'street_label, latitude, longitude' as const;

const PREVIEW_ADDRESS_COLUMNS =
  'street_label:public_street, latitude:public_latitude, longitude:public_longitude' as const;

export const EXPLORER_PAGE_SIZE = 12;

const OWNER_LISTING_COLUMNS =
  'id, title, status, transaction, price, currency, rooms, area_m2, city, photo_path' as const;

const OWNER_LISTINGS_PAGE_SIZE = 12;

const EXPLORER_ORDER: Readonly<
  Record<ExplorerSort, { column: 'published_at' | 'price' | 'area_m2'; ascending: boolean }>
> = {
  relevance: { column: 'published_at', ascending: false },
  newest: { column: 'published_at', ascending: false },
  priceAsc: { column: 'price', ascending: true },
  priceDesc: { column: 'price', ascending: false },
  area: { column: 'area_m2', ascending: false },
};

export async function getListingMapSummary({
  transaction,
  maxPrice,
}: {
  transaction: ListingTransaction;
  maxPrice: number | undefined;
}) {
  const { data, error } = await supabase.rpc('listing_map_summary', {
    p_transaction: transaction,
    ...(maxPrice === undefined ? {} : { p_max_price_eur: maxPrice }),
  });
  if (error) throw toAppError(error);
  return {
    total: data.reduce((sum, county) => sum + county.listing_count, 0),
    counties: data,
  };
}

export async function getListingMapCard(id: string) {
  const { data, error } = await supabase
    .from('public_listings')
    .select(MAP_CARD_COLUMNS)
    .eq('id', id)
    .eq('status', 'approved')
    .single();
  if (error) throw toAppError(error);
  return data;
}

export async function getPublicListing(id: string, viewerId: string | undefined) {
  const { data, error } = await supabase
    .from('public_listings')
    .select(`verification, has_smart_check, ${PUBLIC_ADDRESS_COLUMNS}, ${DETAIL_COLUMNS}`)
    .eq('id', id)
    .eq('status', 'approved')
    .order('position', { referencedTable: 'listing_photos', ascending: true })
    .single();
  if (!error) return data;
  const publicError = toAppError(error);
  if (publicError.code !== 'not_found' || !viewerId) throw publicError;

  const preview = await supabase
    .from('listings')
    .select(`${PREVIEW_ADDRESS_COLUMNS}, ${DETAIL_COLUMNS}`)
    .eq('id', id)
    .eq('owner_id', viewerId)
    .eq('status', 'approved')
    .order('position', { referencedTable: 'listing_photos', ascending: true })
    .single();
  if (preview.error) throw toAppError(preview.error);
  return { ...preview.data, has_smart_check: false, verification: null };
}

export async function listExplorerListings({
  transaction,
  bounds,
  maxPrice,
  sort,
  page,
}: ExplorerListingFilters & { page: number }) {
  const from = page * EXPLORER_PAGE_SIZE;
  const order = EXPLORER_ORDER[sort];
  let query = supabase
    .from('public_listings')
    .select(LISTING_COLUMNS, { count: 'exact' })
    .eq('status', 'approved')
    .eq('transaction', transaction);
  if (bounds) {
    query = query
      .gte('latitude', bounds.south)
      .lte('latitude', bounds.north)
      .gte('longitude', bounds.west)
      .lte('longitude', bounds.east);
  }
  if (maxPrice !== undefined) {
    query = query.eq('currency', EXPLORER_PRICE_CAP_CURRENCY).lte('price', maxPrice);
  }
  const { data, error, count } = await query
    .order(order.column, { ascending: order.ascending })
    .order('id', { ascending: false })
    .range(from, from + EXPLORER_PAGE_SIZE - 1);
  if (error) throw toAppError(error);
  return { items: data, total: count ?? data.length };
}

export async function listListings({ transaction, limit }: ListingFilters) {
  const { data, error, count } = await supabase
    .from('public_listings')
    .select(LISTING_COLUMNS, { count: 'exact' })
    .eq('status', 'approved')
    .eq('transaction', transaction)
    .order('published_at', { ascending: false })
    .order('id', { ascending: false })
    .range(0, limit - 1);
  if (error) throw toAppError(error);
  return { items: data, total: count ?? data.length };
}

export async function listOwnerListings(ownerId: string, page = 0) {
  const from = page * OWNER_LISTINGS_PAGE_SIZE;
  const { data, error } = await supabase
    .from('listings')
    .select(OWNER_LISTING_COLUMNS)
    .eq('owner_id', ownerId)
    .is('revision_of', null)
    .neq('status', 'draft')
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + OWNER_LISTINGS_PAGE_SIZE - 1);
  if (error) throw toAppError(error);
  return { items: data, hasMore: data.length === OWNER_LISTINGS_PAGE_SIZE };
}

export type OwnerListing = Awaited<ReturnType<typeof listOwnerListings>>['items'][number];
