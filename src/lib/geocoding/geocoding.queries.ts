import { queryOptions } from '@tanstack/react-query';
import type { LngLat } from './lng-lat';
import { reverseGeocode, searchAddresses } from './photon.api';

const GEOCODING_STALE_MS = 24 * 60 * 60 * 1000;
const GEOCODING_RETRIES = 1;

export const geocodingQueries = {
  all: () => ['geocoding'] as const,
  reverseKey: () => [...geocodingQueries.all(), 'reverse-address'] as const,
  addressSearch: (query: string) =>
    queryOptions({
      queryKey: [...geocodingQueries.all(), 'address-search', query],
      queryFn: ({ signal }) => searchAddresses(query, signal),
      staleTime: GEOCODING_STALE_MS,
      retry: GEOCODING_RETRIES,
    }),
  reverseAddress: (position: LngLat) =>
    queryOptions({
      queryKey: [...geocodingQueries.reverseKey(), ...position],
      queryFn: ({ signal }) => reverseGeocode(position, signal),
      staleTime: GEOCODING_STALE_MS,
      retry: GEOCODING_RETRIES,
    }),
};
