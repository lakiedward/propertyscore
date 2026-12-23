import { screen, within } from '@testing-library/react';
import ro from '@/i18n/locales/ro/common.json';
import { renderWithProviders } from '@/test/render';
import { ListingMapPopup, type ListingMapPopupContent } from './listing-map-popup';

const listing: ListingMapPopupContent = {
  id: '1',
  title: 'Apartament',
  address: 'Timișoara',
  price: '125.000 €',
  photoUrl: undefined,
  verification: 'none',
  has_smart_check: false,
};

const physical = [ro.brand.physical, ro.site.menu.services.physical];
const smart = [ro.brand.smartcheck, ro.trust.areaReport];

it.each([
  ['none', false, []],
  ['smartcheck', false, []],
  ['physical', false, [physical]],
  ['none', true, [smart]],
  ['physical', true, [physical, smart]],
] as const)(
  'shows only public products on the sheet (%s, %s)',
  async (verification, hasSmartCheck, expected) => {
    const close = vi.fn();
    const { user } = await renderWithProviders(
      <ListingMapPopup
        variant="sheet"
        listing={{ ...listing, verification, has_smart_check: hasSmartCheck }}
        isRent={false}
        onClose={close}
      />,
    );
    expect(await screen.findByText(listing.title)).toBeVisible();
    const items = screen.queryAllByRole('listitem');
    expect(items).toHaveLength(expected.length);
    expect(Boolean(screen.queryByRole('list'))).toBe(expected.length > 0);
    for (const [index, item] of items.entries()) {
      for (const label of expected[index] ?? [])
        expect(within(item).getByText(label)).toBeVisible();
    }
    expect(screen.getByRole('link')).toHaveAttribute('href', '/listings/1');
    await user.click(screen.getByRole('button', { name: ro.actions.close }));
    expect(close).toHaveBeenCalledOnce();
  },
);

it.each([
  ['none', false],
  ['physical', false],
  ['none', true],
  ['physical', true],
] as const)(
  'keeps the standard desktop popup photo height for all badge combinations (%s, %s)',
  async (verification, hasSmartCheck) => {
    await renderWithProviders(
      <ListingMapPopup
        variant="popup"
        listing={{
          ...listing,
          photoUrl: 'https://example.test/photo.webp',
          verification,
          has_smart_check: hasSmartCheck,
        }}
        isRent={false}
        onClose={vi.fn()}
      />,
    );

    const photo = await screen.findByRole('presentation');
    expect(photo).toHaveClass('h-35');
    expect(photo).not.toHaveClass('h-17');
    expect(photo).not.toHaveClass('h-24');
  },
);
