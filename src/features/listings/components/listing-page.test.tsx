import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import ro from '@/i18n/locales/ro/listings.json';
import { buildListing } from '@/test/factories/listing';
import { APARTMENT_DETAILS } from '@/test/factories/listing-details';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

async function openListing(street: string | null) {
  const listing = buildListing();
  server.use(
    http.get(supabaseUrl('/rest/v1/public_listings'), () =>
      HttpResponse.json({
        ...listing,
        ...APARTMENT_DETAILS,
        street_label: street,
        floor: 1,
        building_floors: 4,
        year_built: 1990,
        description: 'Apartament luminos.',
        photos: [],
      }),
    ),
  );
  await renderAppRoute(`/listings/${listing.id}`);
}

describe('ListingPage', { timeout: 20_000 }, () => {
  it('shows an approximate area instead of a pin and says the exact address is not public', async () => {
    await openListing('Str. Școlii');

    expect(await screen.findByRole('img', { name: 'listing-area' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: ro.detail.location.mapLabel })).toBeInTheDocument();
    expect(screen.getByText(ro.detail.location.note)).toBeInTheDocument();
    expect(screen.getAllByText('Str. Școlii, Timișoara')).toHaveLength(2);
  });

  it('shows only the city when the street cannot be published', async () => {
    await openListing(null);

    expect(await screen.findAllByText('Timișoara')).toHaveLength(2);
  });
});
