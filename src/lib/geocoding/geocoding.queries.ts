import { queryOptions } from '@tanstack/react-query';
import type { LngLat } from './lng-lat';
import { isPhotonTimeout, reverseGeocode, searchAddresses } from './photon.api';

const GEOCODING_STALE_MS = 24 * 60 * 60 * 1000;
const WARM_UP_QUERY = 'Strada Republicii';

const retryOnceAfterTimeout = {
  retry: (failureCount: number, error: unknown) => failureCount < 1 && isPhotonTimeout(error),
  retryDelay: 0,
};

export const geocodingQueries = {
  all: () => ['geocoding'] as const,
  reverseKey: () => [...geocodingQueries.all(), 'reverse-address'] as const,
  warmUp: () =>
    queryOptions({
      queryKey: [...geocodingQueries.all(), 'warm-up'],
      queryFn: ({ signal }) => searchAddresses(WARM_UP_QUERY, signal),
      staleTime: GEOCODING_STALE_MS,
      retry: false,
    }),
  addressSearch: (query: string) =>
    queryOptions({
      queryKey: [...geocodingQueries.all(), 'address-search', query],
      queryFn: ({ signal }) => searchAddresses(query, signal),
      staleTime: GEOCODING_STALE_MS,
      ...retryOnceAfterTimeout,
    }),
  reverseAddress: (position: LngLat) =>
    queryOptions({
      queryKey: [...geocodingQueries.reverseKey(), ...position],
      queryFn: ({ signal }) => reverseGeocode(position, signal),
      staleTime: GEOCODING_STALE_MS,
      ...retryOnceAfterTimeout,
    }),
};
