import type { ExplorerCityId } from '@/config/listings-explorer';
import type { ListingTransaction } from '../listing.types';
import { ListingFilterFields } from './listing-filter-fields';
import { ShownCountPill } from './shown-count-pill';

type ListingsMapFiltersProps = {
  ref?: React.Ref<HTMLDivElement>;
  transaction: ListingTransaction;
  cityId: ExplorerCityId | undefined;
  maxPrice: number | undefined;
  shownCount: number | undefined;
  canReset: boolean;
  onTransactionChange: (transaction: ListingTransaction) => void;
  onCityChange: (cityId: ExplorerCityId | undefined) => void;
  onMaxPriceChange: (maxPrice: number | undefined) => void;
  onReset: () => void;
};

export function ListingsMapFilters({
  ref,
  transaction,
  cityId,
  maxPrice,
  shownCount,
  canReset,
  onTransactionChange,
  onCityChange,
  onMaxPriceChange,
  onReset,
}: ListingsMapFiltersProps) {
  return (
    <div className="absolute top-3.5 right-3.5 left-3.5 z-10 flex flex-col items-start gap-2 w760:right-auto w760:max-w-[calc(100%-250px)]">
      <div
        ref={ref}
        className="w-full rounded-xl border border-border bg-card p-1.5 shadow-map-bar w760:w-auto"
      >
        <ListingFilterFields
          layout="bar"
          transaction={transaction}
          cityId={cityId}
          maxPrice={maxPrice}
          canReset={canReset}
          onTransactionChange={onTransactionChange}
          onCityChange={onCityChange}
          onMaxPriceChange={onMaxPriceChange}
          onReset={onReset}
        />
      </div>
      <ShownCountPill count={shownCount} />
    </div>
  );
}
