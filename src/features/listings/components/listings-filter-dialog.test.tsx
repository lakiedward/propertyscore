import { screen, within } from '@testing-library/react';
import { useState } from 'react';
import roCommon from '@/i18n/locales/ro/common.json';
import roListings from '@/i18n/locales/ro/listings.json';
import { renderWithProviders } from '@/test/render';
import type { ListingFilterValues } from '../listing.types';
import { ListingsFilterDialog } from './listings-filter-dialog';

const explore = roListings.explore;

const ALL_FILTERS: ListingFilterValues = {
  transaction: 'rent',
  cityId: 'cluj-napoca',
  maxPrice: 500,
};

const NO_FILTERS: ListingFilterValues = {
  transaction: 'sale',
  cityId: undefined,
  maxPrice: undefined,
};

function DialogHarness({
  values,
  onApply,
}: {
  values: ListingFilterValues;
  onApply: (values: ListingFilterValues) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <ListingsFilterDialog
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      values={values}
      onApply={onApply}
    />
  );
}

async function openDialog(user: { click: (element: Element) => Promise<void> }) {
  await user.click(screen.getByRole('button', { name: new RegExp(explore.filterDialog.open) }));
  return screen.findByRole('alertdialog', { name: explore.filterDialog.title });
}

describe('ListingsFilterDialog', () => {
  it('shows how many filters are active on its button', async () => {
    await renderWithProviders(<DialogHarness values={ALL_FILTERS} onApply={vi.fn()} />);

    expect(
      screen.getByRole('button', {
        name: new RegExp(explore.filterDialog.activeCount_few.replace('{{count}}', '3')),
      }),
    ).toBeInTheDocument();
  });

  it('drops the changes when it is closed and starts again from the applied filters', async () => {
    const onApply = vi.fn();
    const { user } = await renderWithProviders(
      <DialogHarness values={NO_FILTERS} onApply={onApply} />,
    );

    let dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: roListings.transaction.rent }));
    const [closeButton] = within(dialog).getAllByRole('button', { name: roCommon.actions.close });
    if (!closeButton) {
      throw new Error('The dialog has no close button');
    }
    await user.click(closeButton);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    dialog = await openDialog(user);
    expect(within(dialog).getByRole('radio', { name: roListings.transaction.sale })).toBeChecked();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('clears the maximum price when the transaction changes', async () => {
    const onApply = vi.fn();
    const { user } = await renderWithProviders(
      <DialogHarness values={ALL_FILTERS} onApply={onApply} />,
    );

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: roListings.transaction.sale }));
    await user.click(within(dialog).getByRole('button', { name: explore.filterDialog.apply }));

    expect(onApply).toHaveBeenCalledWith({
      transaction: 'sale',
      cityId: 'cluj-napoca',
      maxPrice: undefined,
    });
  });

  it('resets the draft to the default search before it is applied', async () => {
    const onApply = vi.fn();
    const { user } = await renderWithProviders(
      <DialogHarness values={ALL_FILTERS} onApply={onApply} />,
    );

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: explore.filters.reset }));
    await user.click(within(dialog).getByRole('button', { name: explore.filterDialog.apply }));

    expect(onApply).toHaveBeenCalledWith(NO_FILTERS);
  });
});
