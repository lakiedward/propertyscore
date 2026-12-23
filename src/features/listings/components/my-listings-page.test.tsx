import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MY_LISTINGS_PAGE_SIZE } from '../api/my-listings.api';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/myListings.json';
import { signedInAs } from '@/test/factories/auth';
import { buildMyListing, toMyListingRow } from '@/test/factories/my-listing';
import { myListingsResponse, SEEDED_MY_LISTINGS } from '@/test/msw/handlers/my-listings';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

import { getListingSmartCheck, setListingSmartCheck } from '../api/listing-smart-check.api';
vi.mock('@/features/listings/api/listing-smart-check.api', () => ({
  getListingSmartCheck: vi.fn(),
  setListingSmartCheck: vi.fn(),
  createListingOnlineReport: vi.fn(),
}));

const [REJECTED, BLOCKED] = SEEDED_MY_LISTINGS;

function cardOf(title: string) {
  return screen.getByRole('article', { name: title });
}

describe('MyListingsPage', { timeout: 20_000 }, () => {
  it('keeps the report private until selection and consent, then removes only the badge', async () => {
    const listing = buildMyListing({ status: 'approved' });
    const updatedAt = '2026-01-01T10:00:00Z';
    const reportId = 'dabc0000-0000-4000-8000-000000000021';
    let visible = false;
    vi.mocked(getListingSmartCheck).mockImplementation(() =>
      Promise.resolve({
        id: listing.id,
        title: listing.title,
        street_label: listing.street_label,
        city: listing.city,
        latitude: 45,
        longitude: 21,
        updated_at: updatedAt,
        has_smart_check: visible,
        reports: [
          { id: reportId, generated_at: updatedAt, number: 12 },
          { id: 'dabc0000-0000-4000-8000-000000000022', generated_at: updatedAt, number: 13 },
        ],
      }),
    );
    vi.mocked(setListingSmartCheck).mockImplementation((_, choice) => {
      visible = choice !== null;
      return Promise.resolve();
    });
    server.use(
      myListingsResponse([listing]),
      http.get(supabaseUrl('/rest/v1/smartcheck_unlimited_accounts'), () =>
        HttpResponse.json([{ user_id: listing.owner_id }]),
      ),
    );
    const { user } = await renderAppRoute('/account/listings', { auth: signedInAs() });
    await user.click(await screen.findByRole('button', { name: roCommon.brand.smartcheck }));
    expect(await screen.findByRole('link', { name: ro.marker.location })).toHaveAttribute(
      'href',
      '/check?listing=' + listing.id,
    );
    const consent = screen.getByRole('checkbox', { name: ro.marker.consent });
    expect(consent).not.toBeChecked();
    await user.click(screen.getByRole('radio', { name: /#13/ }));
    expect(screen.getByRole('button', { name: ro.marker.publish })).toBeDisabled();
    await user.click(consent);
    await user.click(screen.getByRole('radio', { name: /#12/ }));
    expect(consent).not.toBeChecked();
    expect(screen.getByRole('button', { name: ro.marker.publish })).toBeDisabled();
    await user.click(consent);
    expect(setListingSmartCheck).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: ro.marker.publish }));
    await user.click(await screen.findByRole('button', { name: ro.marker.remove }));
    expect(await screen.findByText(ro.marker.removed)).toBeVisible();
    expect(vi.mocked(setListingSmartCheck).mock.calls).toEqual([
      [listing.id, { reportId, updatedAt }],
      [listing.id, null],
    ]);
  });

  it('shows each listing with its status, the admin reason and the right action', async () => {
    await renderAppRoute('/account/listings', { auth: signedInAs() });

    expect(await screen.findByRole('list', { name: ro.list.label })).toBeInTheDocument();

    const rejected = cardOf(REJECTED?.title ?? '');
    expect(within(rejected).getByText(ro.status.rejected)).toBeInTheDocument();
    expect(within(rejected).getByText(REJECTED?.decisions[0]?.message ?? '')).toBeInTheDocument();
    expect(within(rejected).getByRole('link', { name: ro.list.edit })).toHaveAttribute(
      'href',
      `/account/listings/${REJECTED?.id ?? ''}`,
    );

    const blocked = cardOf(BLOCKED?.title ?? '');
    expect(within(blocked).getByText(ro.status.blocked)).toBeInTheDocument();
    expect(within(blocked).queryByRole('link')).not.toBeInTheDocument();
    expect(within(blocked).queryByRole('button')).not.toBeInTheDocument();
  });

  it('opens a copy of a published listing for editing and keeps the published one live', async () => {
    const published = buildMyListing({ status: 'approved', title: 'Casă cu grădină, Freidorf' });
    const pendingCopy = buildMyListing({
      status: 'approved',
      title: 'Apartament 2 camere, Iosefin',
    });
    const copy = buildMyListing({ status: 'pending_approval', revision_of: pendingCopy.id });
    server.use(myListingsResponse([published, pendingCopy, copy]));
    const { user, router } = await renderAppRoute('/account/listings', { auth: signedInAs() });

    const waiting = cardOf(pendingCopy.title);
    expect(await within(waiting).findByText(ro.list.revision.pending_approval)).toBeInTheDocument();
    expect(within(waiting).queryByRole('button', { name: ro.list.edit })).not.toBeInTheDocument();
    expect(within(waiting).getByRole('link', { name: ro.list.view })).toHaveAttribute(
      'href',
      `/listings/${pendingCopy.id}`,
    );
    expect(screen.getAllByRole('article')).toHaveLength(2);

    await user.click(within(cardOf(published.title)).getByRole('button', { name: ro.list.edit }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        '/account/listings/c1000000-0000-4000-8000-000000008888',
      );
    });
  });

  it('invites the owner to add a first listing', async () => {
    server.use(myListingsResponse([]));
    await renderAppRoute('/account/listings', { auth: signedInAs() });

    expect(await screen.findByText(ro.list.empty.title)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: ro.list.add })).toHaveAttribute(
      'href',
      '/account/listings/new',
    );
  });

  it('loads the next listings only when the owner asks for them', async () => {
    const listings = Array.from({ length: MY_LISTINGS_PAGE_SIZE + 1 }, () =>
      buildMyListing({ status: 'draft' }),
    );
    server.use(
      http.get(supabaseUrl('/rest/v1/my_listings'), ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset') ?? '0');
        return HttpResponse.json(
          listings
            .slice(offset, offset + MY_LISTINGS_PAGE_SIZE)
            .map((listing) => toMyListingRow(listing)),
        );
      }),
    );
    const { user } = await renderAppRoute('/account/listings', { auth: signedInAs() });

    expect(await screen.findAllByRole('article')).toHaveLength(MY_LISTINGS_PAGE_SIZE);

    await user.click(screen.getByRole('button', { name: ro.list.more }));

    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(MY_LISTINGS_PAGE_SIZE + 1);
    });
    expect(screen.queryByRole('button', { name: ro.list.more })).not.toBeInTheDocument();
  });

  it('shows the error page when the listings cannot be read', async () => {
    server.use(
      http.get(supabaseUrl('/rest/v1/my_listings'), () =>
        HttpResponse.json({ code: 'XX000', message: 'boom' }, { status: 500 }),
      ),
    );
    await renderAppRoute('/account/listings', { auth: signedInAs() });

    expect(await screen.findByRole('button', { name: roCommon.actions.retry })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: ro.list.label })).not.toBeInTheDocument();
  });
});
