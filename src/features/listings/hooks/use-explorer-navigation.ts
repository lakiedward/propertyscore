import { getRouteApi, useRouter } from '@tanstack/react-router';
import { DEFAULT_TRANSACTION } from '@/config/home-search';
import { DEFAULT_EXPLORER_SORT, type ExplorerView } from '@/config/listings-explorer';
import type { ListingsExplorerSearch, ListingsExplorerSearchPatch } from '../listing.types';

const route = getRouteApi('/_site/listings/');

export function useExplorerNavigation() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const router = useRouter();

  const explorerSearch: ListingsExplorerSearch = {
    transaction: search.transaction ?? DEFAULT_TRANSACTION,
    city: search.city,
    maxPrice: search.price,
    sort: search.sort ?? DEFAULT_EXPLORER_SORT,
    view: search.view ?? 'list',
  };

  const onViewChange = (view: ExplorerView) => {
    if (view === 'map') {
      void navigate({
        search: (previous) => ({ ...previous, view: 'map' }),
        state: { isListingsMapFromList: true },
      });
      return;
    }
    if (router.state.location.state.isListingsMapFromList === true) {
      router.history.back();
      return;
    }
    void navigate({ search: (previous) => ({ ...previous, view: undefined }), replace: true });
  };

  const onSearchChange = (patch: ListingsExplorerSearchPatch) => {
    void navigate({
      search: (previous) => {
        const next = { ...previous };
        if ('transaction' in patch) {
          next.transaction =
            patch.transaction === DEFAULT_TRANSACTION ? undefined : patch.transaction;
        }
        if ('city' in patch) {
          next.city = patch.city;
        }
        if ('maxPrice' in patch) {
          next.price = patch.maxPrice;
        }
        if ('sort' in patch) {
          next.sort = patch.sort === DEFAULT_EXPLORER_SORT ? undefined : patch.sort;
        }
        return next;
      },
      replace: true,
    });
  };

  return { search: explorerSearch, onViewChange, onSearchChange };
}
