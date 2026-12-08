import { useMediaQuery } from '@/hooks/use-media-query';

export function useIsNarrowScreen(): boolean {
  return useMediaQuery('(max-width: 760px)');
}
