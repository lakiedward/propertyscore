import { SlidersHorizontalIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Button } from '@/components/ui/button';
import type { ListingFilterValues } from '../listing.types';
import { activeFilterCount, DEFAULT_LISTING_FILTERS } from '../listing.utils';
import { ListingFilterFields } from './listing-filter-fields';

type ListingsFilterDialogProps = {
  values: ListingFilterValues;
  onApply: (values: ListingFilterValues) => void;
  onOpenChange: (isOpen: boolean) => void;
  isOpen: boolean;
};

export function ListingsFilterDialog({
  values,
  onApply,
  onOpenChange,
  isOpen,
}: ListingsFilterDialogProps) {
  const { t } = useTranslation(['listings', 'common']);
  const [draft, setDraft] = useState(values);
  const count = activeFilterCount(values);

  const handleOpenChange = (open: boolean) => {
    if (open) {
      setDraft(values);
    }
    onOpenChange(open);
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      title={t('explore.filterDialog.title')}
      description={t('explore.filterDialog.description')}
      confirmLabel={t('explore.filterDialog.apply')}
      cancelLabel={t('common:actions.close')}
      onConfirm={() => {
        onApply(draft);
        onOpenChange(false);
      }}
      trigger={
        <Button variant="outline" shape="pill" className="shadow-map-control">
          <SlidersHorizontalIcon aria-hidden className="size-5" />
          {t('explore.filterDialog.open')}
          {count > 0 ? (
            <span className="grid size-5.5 place-items-center rounded-full bg-primary text-meta font-extrabold text-primary-foreground tabular-nums">
              <span aria-hidden="true">{count}</span>
              <span className="sr-only">{t('explore.filterDialog.activeCount', { count })}</span>
            </span>
          ) : null}
        </Button>
      }
    >
      <ListingFilterFields
        layout="stack"
        transaction={draft.transaction}
        cityId={draft.cityId}
        maxPrice={draft.maxPrice}
        canReset={activeFilterCount(draft) > 0}
        onTransactionChange={(transaction) => {
          setDraft((current) => ({ ...current, transaction, maxPrice: undefined }));
        }}
        onCityChange={(cityId) => {
          setDraft((current) => ({ ...current, cityId }));
        }}
        onMaxPriceChange={(maxPrice) => {
          setDraft((current) => ({ ...current, maxPrice }));
        }}
        onReset={() => {
          setDraft(DEFAULT_LISTING_FILTERS);
        }}
      />
    </ConfirmDialog>
  );
}
