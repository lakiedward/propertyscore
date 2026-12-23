import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import { listingQueries } from './listings.queries';

async function readBadges(ids: string[], signal: AbortSignal) {
  const physical: Record<string, boolean> = {};
  const smart: Record<string, boolean> = {};
  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100);
    const { data, error } = await supabase
      .from('public_listings')
      .select('id,has_smart_check,verification')
      .in('id', batch)
      .abortSignal(signal);
    if (error) throw toAppError(error);
    for (const id of batch) {
      smart[id] = false;
      physical[id] = false;
    }
    for (const row of data)
      if (row.id) {
        smart[row.id] = row.has_smart_check;
        physical[row.id] = row.verification === 'physical';
      }
  }
  return { smart, physical };
}

export function usePublicBadges(listingIds: string[]) {
  return usePublicProducts(listingIds)?.smart;
}

export function usePublicProducts(listingIds: string[]) {
  const ids = [...new Set(listingIds)].sort();
  return useQuery({
    queryKey: [...listingQueries.all(), 'badges', ids],
    queryFn: ({ signal }) => readBadges(ids, signal),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    meta: { silent: true },
    refetchInterval: 10000,
    refetchIntervalInBackground: false,
  }).data;
}
