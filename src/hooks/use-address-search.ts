import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { geocodingQueries } from '@/lib/geocoding/geocoding.queries';

const SEARCH_DELAY_MS = 350;
const MIN_QUERY_LENGTH = 3;
export const SLOW_SEARCH_MS = 2000;

export function useAddressSearch(text: string, isEnabled: boolean) {
  const [query, setQuery] = useState('');
  const [isSlow, setIsSlow] = useState(false);
  const trimmed = text.trim();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(trimmed);
    }, SEARCH_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const canSearch = isEnabled && query.length >= MIN_QUERY_LENGTH && query === trimmed;
  const search = useQuery({
    ...geocodingQueries.addressSearch(query),
    enabled: canSearch,
    placeholderData: keepPreviousData,
  });

  const isSearching =
    isEnabled && trimmed.length >= MIN_QUERY_LENGTH && (query !== trimmed || search.isFetching);

  const isRequesting = canSearch && search.isFetching;

  useEffect(() => {
    if (!isRequesting) {
      return;
    }
    const timer = window.setTimeout(() => {
      setIsSlow(true);
    }, SLOW_SEARCH_MS);
    return () => {
      window.clearTimeout(timer);
      setIsSlow(false);
    };
  }, [isRequesting]);

  return {
    query,
    matches: canSearch ? (search.data ?? []) : [],
    isSearching,
    isSlow: isRequesting && isSlow,
    isEmpty: canSearch && search.isSuccess && !search.isPlaceholderData && search.data.length === 0,
    isError: canSearch && search.isError,
  };
}
