import { cva } from 'class-variance-authority';
import { RotateCcwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import {
  EXPLORER_ALL_ROMANIA,
  EXPLORER_CITIES,
  EXPLORER_PRICE_CAP_CURRENCY,
  EXPLORER_PRICE_CAPS,
  type ExplorerCityId,
} from '@/config/listings-explorer';
import { formatPrice } from '@/i18n/format';
import { oneOf } from '@/lib/utils';
import type { ListingTransaction } from '../listing.types';
import { TransactionSwitch } from './transaction-switch';

const ANY_PRICE = 'any';

const fieldsVariants = cva('', {
  variants: {
    layout: {
      bar: 'flex w-full flex-wrap items-center gap-2 w760:w-auto',
      stack: 'grid grid-cols-2 gap-2.5',
    },
  },
});

const selectTriggerVariants = cva(
  'h-11 min-w-0 rounded-md border-border px-3 text-caption font-bold text-brand',
  {
    variants: {
      layout: {
        bar: 'grow basis-32 w760:min-w-auto w760:grow-0 w760:basis-auto',
        stack: 'w-full',
      },
    },
  },
);

const resetVariants = cva('px-3.5 text-caption font-action whitespace-nowrap', {
  variants: {
    layout: {
      bar: '',
      stack: 'col-span-2',
    },
  },
});

type ListingFilterFieldsProps = {
  layout: 'bar' | 'stack';
  transaction: ListingTransaction;
  cityId: ExplorerCityId | undefined;
  maxPrice: number | undefined;
  canReset: boolean;
  onTransactionChange: (transaction: ListingTransaction) => void;
  onCityChange: (cityId: ExplorerCityId | undefined) => void;
  onMaxPriceChange: (maxPrice: number | undefined) => void;
  onReset: () => void;
};

export function ListingFilterFields({
  layout,
  transaction,
  cityId,
  maxPrice,
  canReset,
  onTransactionChange,
  onCityChange,
  onMaxPriceChange,
  onReset,
}: ListingFilterFieldsProps) {
  const { t } = useTranslation('listings');
  const caps = EXPLORER_PRICE_CAPS[transaction];
  const cityIds = EXPLORER_CITIES.map((city) => city.id);

  return (
    <div className={fieldsVariants({ layout })}>
      <TransactionSwitch
        variant={layout === 'bar' ? 'segment' : 'block'}
        value={transaction}
        onChange={onTransactionChange}
        label={t('explore.filters.transactionLabel')}
        className={layout === 'stack' ? 'col-span-2' : undefined}
      />
      <Select
        value={cityId ?? EXPLORER_ALL_ROMANIA}
        onValueChange={(value) => {
          onCityChange(oneOf(cityIds, value));
        }}
      >
        <SelectTrigger
          aria-label={t('explore.filters.cityLabel')}
          className={selectTriggerVariants({ layout })}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={EXPLORER_ALL_ROMANIA}>{t('explore.filters.allRomania')}</SelectItem>
          {EXPLORER_CITIES.map((city) => (
            <SelectItem key={city.id} value={city.id}>
              {city.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={maxPrice === undefined ? ANY_PRICE : String(maxPrice)}
        onValueChange={(value) => {
          const cap = caps.find((candidate) => String(candidate) === value);
          onMaxPriceChange(cap);
        }}
      >
        <SelectTrigger
          aria-label={t('explore.filters.priceLabel')}
          className={selectTriggerVariants({ layout })}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY_PRICE}>{t(`explore.filters.anyPrice.${transaction}`)}</SelectItem>
          {caps.map((cap) => (
            <SelectItem key={cap} value={String(cap)}>
              {t(`explore.filters.priceCap.${transaction}`, {
                price: formatPrice(cap, EXPLORER_PRICE_CAP_CURRENCY),
              })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {canReset ? (
        <Button
          variant="outlineDestructive"
          onClick={onReset}
          className={resetVariants({ layout })}
        >
          <RotateCcwIcon aria-hidden className="size-5" />
          {t('explore.filters.reset')}
        </Button>
      ) : null}
    </div>
  );
}
