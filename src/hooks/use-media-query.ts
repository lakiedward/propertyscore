import { useSyncExternalStore } from 'react';

export const BELOW_SM_QUERY = '(max-width: 639px)';

export const BELOW_W760_QUERY = '(max-width: 760px)';

export const BELOW_W820_QUERY = '(max-width: 820px)';

export const MD_UP_QUERY = '(min-width: 768px)';

export const BELOW_MD_QUERY = '(max-width: 767px)';

export const BELOW_LG_QUERY = '(max-width: 1023px)';

export const TABLET_QUERY = '(min-width: 768px) and (max-width: 1023px)';

export const BELOW_W1059_QUERY = '(max-width: 1059px)';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => {
        list.removeEventListener('change', onChange);
      };
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
