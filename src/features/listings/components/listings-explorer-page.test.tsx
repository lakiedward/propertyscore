import { changeLocale } from '@/i18n/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import roCommon from '@/i18n/locales/ro/common.json';
import roListings from '@/i18n/locales/ro/listings.json';
import { mapCanvasStubControl } from '@/test/mocks/map-canvas-control';
import { stubMatchMedia } from '@/test/mocks/match-media';
import { listingsResponse, seededListing } from '@/test/msw/handlers/listings';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const explore = roListings.explore;

function withCount(template: string, count: number) {
  return template.replace('{{count}}', String(count));
}

async function findCards() {
  return screen.findByRole('list', { name: explore.list.label });
}

function tilePinOf(title: string) {
  const listing = seededListing(title);
  return {
    id: listing.id,
    position: [listing.longitude, listing.latitude] satisfies [number, number],
    price: listing.price,
    currency: listing.currency,
    hasSmartCheck: listing.has_smart_check,
  };
}

describe('ListingsExplorerPage', { timeout: 20_000 }, () => {
  afterEach(() => {
    mapCanvasStubControl.tilePins = [];
    mapCanvasStubControl.shouldFail = false;
  });

  it('shows the total from the map summary and the listings of the map area below it', async () => {
    await renderAppRoute('/listings');

    expect(
      await screen.findByRole('heading', { level: 1, name: explore.title.sale }),
    ).toBeInTheDocument();
    const cards = await findCards();
    expect(within(cards).getAllByRole('button', { name: explore.list.showOnMap })).toHaveLength(2);
    expect(within(cards).getAllByText(roCommon.trust.smartcheck)).toHaveLength(1);
    expect(within(cards).getByText(roCommon.trust.areaReport)).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(within(cards).getByText(roCommon.trust.physical)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: withCount(explore.list.inView_few, 2) }),
    ).toBeInTheDocument();
    expect(await screen.findByText(withCount(explore.shown_few, 2))).toBeInTheDocument();
  });

  it('refreshes both the card and the open popup when a badge changes', async () => {
    const { user, queryClient } = await renderAppRoute('/listings');
    const cards = await findCards();
    const card = within(cards)
      .getAllByRole('listitem')
      .find((item) => within(item).queryByText('Apartament cu 3 camere'));
    if (!card) throw new Error('Missing card');
    await user.click(within(card).getByRole('button', { name: explore.list.showOnMap }));
    const map = await screen.findByRole('region', { name: explore.mapLabel });
    await within(map).findByText('Apartament cu 3 camere');
    let smart = true;
    let physical = true;
    let missing = false;
    server.use(
      http.get(supabaseUrl('/rest/v1/public_listings'), ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get('select')).toBe('id,has_smart_check,verification');
        if (missing) return HttpResponse.json([]);
        return HttpResponse.json([
          {
            id: seededListing('Apartament cu 3 camere').id,
            has_smart_check: smart,
            verification: physical ? 'physical' : 'none',
          },
        ]);
      }),
    );
    for (const state of ['both', 'smart', 'physical', 'missing', 'both']) {
      missing = state === 'missing';
      smart = state === 'both' || state === 'smart';
      physical = state === 'both' || state === 'physical';
      await queryClient.refetchQueries({ queryKey: ['listings', 'badges'] });
      await waitFor(() => {
        for (const root of [map, card]) {
          expect(!!within(root).queryByText(roCommon.trust.areaReport)).toBe(smart);
          expect(!!within(root).queryByText(roCommon.trust.physical)).toBe(physical);
        }
        const label =
          within(map).getByRole('img', { name: /125/ }).getAttribute('aria-label') ?? '';
        expect(label.includes('Property Fizic')).toBe(physical);
        expect(label.includes('Smart Check')).toBe(smart);
      });
    }
  });

  it('updates the selected price and accessible name without reselecting after changing language', async () => {
    mapCanvasStubControl.tilePins = [tilePinOf('Apartament cu 3 camere')];
    const { user } = await renderAppRoute('/listings', { locale: 'en' });
    await user.click(await screen.findByRole('button', { name: /€125k/ }));
    expect(await screen.findByRole('img', { name: /€125,000/ })).toHaveTextContent('€125k');
    await act(async () => {
      await changeLocale('ro');
    });
    expect(await screen.findByRole('img', { name: /125\.000\s€/ })).toHaveTextContent('125k €');
  });

  it('opens at the top of the page, with the map first', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    scrollTo.mockClear();

    await renderAppRoute('/listings');

    await waitFor(() => {
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' });
    });
    scrollTo.mockRestore();
  });

  it('opens a home picked on the map with its details and closes it again', async () => {
    mapCanvasStubControl.tilePins = [tilePinOf('Apartament cu 3 camere')];
    const { user } = await renderAppRoute('/listings');

    const map = await screen.findByRole('region', { name: explore.mapLabel });
    await user.click(await within(map).findByRole('button', { name: /125/ }));

    expect(await within(map).findByRole('link', { name: explore.popup.viewListing })).toBeVisible();
    expect(within(map).getByText('Apartament cu 3 camere')).toBeInTheDocument();

    await user.click(within(map).getByRole('button', { name: roCommon.actions.close }));

    expect(
      within(map).queryByRole('link', { name: explore.popup.viewListing }),
    ).not.toBeInTheDocument();
  });

  it('lists every listing when the map area is not used', async () => {
    const { user } = await renderAppRoute('/listings');

    await findCards();
    await user.click(screen.getByRole('checkbox', { name: explore.list.onlyInView }));

    expect(
      await screen.findByRole('heading', { level: 2, name: withCount(explore.list.all_few, 2) }),
    ).toBeInTheDocument();
  });

  it('switches to listings for rent and keeps the choice in the address', async () => {
    const { user, router } = await renderAppRoute('/listings');

    await user.click(await screen.findByRole('radio', { name: roListings.transaction.rent }));

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ transaction: 'rent' });
    });
    expect(
      await screen.findByRole('heading', { level: 2, name: withCount(explore.list.inView_one, 1) }),
    ).toBeInTheDocument();
  });

  it('keeps only the homes up to the maximum price from the address', async () => {
    await renderAppRoute('/listings?price=100000');

    expect(await screen.findByText(withCount(explore.shown_one, 1))).toBeInTheDocument();
    const cards = await findCards();
    await waitFor(() => {
      expect(within(cards).getAllByRole('button', { name: explore.list.showOnMap })).toHaveLength(
        1,
      );
    });
    expect(screen.getByRole('button', { name: explore.filters.reset })).toBeInTheDocument();
  });

  it('says when there is no listing at all for the chosen transaction', async () => {
    server.use(
      http.get(supabaseUrl('/rest/v1/public_listings'), () => listingsResponse([])),
      http.post(supabaseUrl('/rest/v1/rpc/listing_map_summary'), () => HttpResponse.json([])),
    );
    await renderAppRoute('/listings');

    expect(await screen.findByText(explore.empty.none.sale)).toBeInTheDocument();
  });

  it('opens the map on the whole screen and goes back to the list', async () => {
    const { user } = await renderAppRoute('/listings');

    await user.click(await screen.findByRole('button', { name: explore.showMap }));

    expect(screen.getByRole('button', { name: explore.showList })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: explore.controls.exitFullScreen })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('scrolls from the map down to the list of homes', async () => {
    const { user } = await renderAppRoute('/listings');
    const list = await findCards();
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');

    await user.click(screen.getByRole('button', { name: explore.controls.scrollToList }));

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toContainElement(list);
  });

  it('hides the button to the list while the map fills the screen', async () => {
    const { user } = await renderAppRoute('/listings');

    await user.click(await screen.findByRole('button', { name: explore.controls.fullScreen }));

    expect(
      screen.queryByRole('button', { name: explore.controls.scrollToList }),
    ).not.toBeInTheDocument();
  });

  it('explains when the map cannot be drawn and still lists every listing', async () => {
    mapCanvasStubControl.shouldFail = true;
    await renderAppRoute('/listings');

    expect(await screen.findByText(explore.mapError)).toBeInTheDocument();
    const cards = await findCards();
    expect(within(cards).getAllByRole('button', { name: explore.list.showOnMap })).toHaveLength(2);
  });

  it('lists the homes under the filter box on a phone, without drawing the map', async () => {
    stubMatchMedia(true);
    await renderAppRoute('/listings');

    expect(
      await screen.findByRole('heading', { level: 1, name: explore.title.sale }),
    ).toBeInTheDocument();
    const cards = await findCards();
    expect(within(cards).getAllByRole('button', { name: explore.list.showOnMap })).toHaveLength(2);
    expect(screen.queryByRole('region', { name: explore.mapLabel })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', { name: explore.list.onlyInView }),
    ).not.toBeInTheDocument();
  });

  it('applies the filters of the phone map only when they are confirmed', async () => {
    stubMatchMedia(true);
    const { user, router } = await renderAppRoute('/listings');

    await user.click(await screen.findByRole('button', { name: explore.showMap }));
    expect(await screen.findByRole('region', { name: explore.mapLabel })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: explore.filterDialog.open }));
    const dialog = await screen.findByRole('alertdialog', { name: explore.filterDialog.title });
    await user.click(within(dialog).getByRole('radio', { name: roListings.transaction.rent }));
    expect(within(dialog).getByRole('radio', { name: roListings.transaction.rent })).toBeChecked();
    expect(router.state.location.search).toEqual({ view: 'map' });

    await user.click(within(dialog).getByRole('button', { name: explore.filterDialog.apply }));

    expect(
      await screen.findByRole('heading', { level: 1, name: explore.title.rent }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('closes the map with Escape only when no layer on it caught the key', async () => {
    stubMatchMedia(true);
    const { user, router } = await renderAppRoute('/listings');

    await user.click(await screen.findByRole('button', { name: explore.showMap }));
    await user.click(
      await screen.findByRole('button', { name: new RegExp(explore.filterDialog.open) }),
    );
    await screen.findByRole('alertdialog', { name: explore.filterDialog.title });

    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(router.state.location.search).toEqual({ view: 'map' });
    expect(screen.getByRole('region', { name: explore.mapLabel })).toBeInTheDocument();
  });

  it('goes back in history to the list when the map was opened from it', async () => {
    stubMatchMedia(true);
    const { user, router } = await renderAppRoute('/listings');

    await user.click(await screen.findByRole('button', { name: explore.showMap }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ view: 'map' });
    });

    await user.click(screen.getByRole('button', { name: explore.showList }));

    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
    expect(router.history.canGoBack()).toBe(false);
  });

  it('replaces the map with the list when the page was opened on the map', async () => {
    stubMatchMedia(true);
    const { user, router } = await renderAppRoute('/listings?view=map');

    await user.click(await screen.findByRole('button', { name: explore.showList }));

    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
    expect(router.state.location.pathname).toBe('/listings');
    expect(router.history.canGoBack()).toBe(false);
  });

  it('closes the chosen home when the phone map closes', async () => {
    stubMatchMedia(true);
    mapCanvasStubControl.tilePins = [tilePinOf('Apartament cu 3 camere')];
    const { user } = await renderAppRoute('/listings');

    await user.click(await screen.findByRole('button', { name: explore.showMap }));
    const map = await screen.findByRole('region', { name: explore.mapLabel });
    await user.click(await within(map).findByRole('button', { name: /125/ }));
    expect(await screen.findByRole('dialog', { name: explore.popup.label })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: explore.showList }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: explore.mapLabel })).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog', { name: explore.popup.label })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: explore.showMap }));
    await screen.findByRole('region', { name: explore.mapLabel });
    expect(screen.queryByRole('dialog', { name: explore.popup.label })).not.toBeInTheDocument();
  });

  it('opens the phone map on a home from its card', async () => {
    stubMatchMedia(true);
    const { user, router } = await renderAppRoute('/listings');

    const cards = await findCards();
    const [showOnMap] = within(cards).getAllByRole('button', { name: explore.list.showOnMap });
    if (!showOnMap) {
      throw new Error('No card to show on the map');
    }
    await user.click(showOnMap);

    expect(await screen.findByRole('region', { name: explore.mapLabel })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ view: 'map' });
  });

  it('lists only the homes around the chosen city on a phone', async () => {
    stubMatchMedia(true);
    await renderAppRoute('/listings?city=cluj-napoca');

    expect(
      await screen.findByText(explore.list.scopeCity.sale.replace('{{city}}', 'Cluj-Napoca')),
    ).toBeInTheDocument();
    expect(await screen.findByText(explore.empty.filters.title)).toBeInTheDocument();
  });
});
