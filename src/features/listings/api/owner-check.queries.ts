import { queryOptions } from '@tanstack/react-query';
import { getListingSmartCheck } from './listing-smart-check.api';

export function ownerCheckOptions(ownerId: string, listingId: string) {
  return queryOptions({
    queryKey: ['owner-listing-smart-check', ownerId, listingId],
    enabled: Boolean(ownerId && listingId),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: () => getListingSmartCheck(listingId),
  });
}
