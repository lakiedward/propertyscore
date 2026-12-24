import { act, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { env } from '@/config/env';
import { formatList } from '@/i18n/format';
import { changeLocale } from '@/i18n/i18n';
import enCommon from '@/i18n/locales/en/common.json';
import en from '@/i18n/locales/en/smartCheck.json';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { SLOW_SEARCH_MS } from '@/hooks/use-address-search';
import { PHOTON_TIMEOUT_MS } from '@/lib/geocoding/photon.api';
import { signedInAs, TEST_USER_ID } from '@/test/factories/auth';
import { buildProfile } from '@/test/factories/profile';
import { buildCheckOrder, buildReportRow } from '@/test/factories/smart-check-report';
import { mapCanvasStubControl, STUB_PICK_LABEL } from '@/test/mocks/map-canvas-control';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

import { AppError } from '@/lib/errors';
import { getListingSmartCheck, createListingOnlineReport } from '@/features/listings';
vi.mock('@/features/listings/api/listing-smart-check.api', () => ({
  getListingSmartCheck: vi.fn(),
  setListingSmartCheck: vi.fn(),
  createListingOnlineReport: vi.fn(),
}));

function setupListing(id: string) {
  vi.mocked(getListingSmartCheck).mockResolvedValue({
    id,
    title: 'Studio',
    street_label: 'Strada Test 12',
    city: 'Timișoara',
    latitude: lat,
    longitude: lng,
    updated_at: '2026-01-01T10:00:00Z',
    reports: [],
    has_smart_check: false,
  });
  server.use(http.get(unlimitedAccessUrl, () => HttpResponse.json([{ user_id: TEST_USER_ID }])));
}
vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

it('uses only the private listing point and explicitly leaves listing mode', async () => {
  const id = 'c1000000-0000-4000-8000-000000000001';
  setupListing(id);
  const { user, router } = await renderAppRoute(
    '/check?listing=' + id + '&address=Wrong&lat=42&lng=25&step=payment',
    { auth: signedInAs() },
  );
  expect(await screen.findByText('Strada Test 12, Timișoara')).toBeVisible();
  expect(screen.queryByText('Wrong')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: STUB_PICK_LABEL })).not.toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: ro.listing.exit }));
  await waitFor(() => expect(router.state.location.href).toBe('/check'));
}, 20000);

it('requires a new confirmation after the listing changes and skips payment', async () => {
  const id = 'c1000000-0000-4000-8000-000000000001';
  setupListing(id);
  vi.mocked(createListingOnlineReport).mockRejectedValueOnce(
    new AppError('conflict', 'listing_version_changed'),
  );
  server.use(
    http.post(supabaseUrl('/rest/v1/rpc/check_online_coverage'), () =>
      HttpResponse.json({ covered: true, reason: null }),
    ),
  );
  const { user } = await renderAppRoute('/check?listing=' + id, { auth: signedInAs() });
  await user.click(await screen.findByRole('button', { name: ro.listing.confirm }));
  expect(await screen.findByRole('button', { name: ro.listing.next })).toBeVisible();
  expect(screen.queryByText(ro.check.bar.continueTo.payment)).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: ro.check.details.skip }));
  expect(await screen.findByRole('heading', { name: ro.listing.review })).toHaveFocus();
  await user.click(await screen.findByRole('button', { name: ro.check.payment.generate }));
  expect(await screen.findByText(ro.listing.changed)).toBeVisible();
  expect(createListingOnlineReport).toHaveBeenCalledWith(
    id,
    '2026-01-01T10:00:00Z',
    { locale: 'ro' },
    expect.any(String),
  );
  expect(screen.getByRole('button', { name: ro.check.payment.generate })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: ro.listing.reload }));
  expect(await screen.findByRole('button', { name: ro.listing.confirm })).toBeVisible();
}, 20000);

const unlimitedAccessUrl = supabaseUrl('/rest/v1/smartcheck_unlimited_accounts');
const { address, latitude: lat, longitude: lng } = buildCheckOrder();
const location = { address, lat, lng };

const locales = [
  {
    locale: 'ro',
    copy: ro.check,
    product: roCommon.brand.smartcheck,
    freePrice: '0 lei',
    standardPrice: '30 lei',
  },
  {
    locale: 'en',
    copy: en.check,
    product: enCommon.brand.smartcheck,
    freePrice: 'RON 0',
    standardPrice: 'RON 30',
  },
] as const;

function stepEyebrow({ copy }: Pick<(typeof locales)[number], 'copy'>, stepNumber: number) {
  return copy.stepOf.replace('{{step}}', String(stepNumber)).replace('{{total}}', '5');
}

function orderBar({ copy }: Pick<(typeof locales)[number], 'copy'>) {
  return within(screen.getByRole('region', { name: copy.bar.label }));
}

type RenderOptions = NonNullable<Parameters<typeof renderAppRoute>[1]>;

function renderCheckout(
  step: 'address' | 'payment',
  options: RenderOptions = {},
  extraSearch = '',
) {
  server.use(
    http.get(supabaseUrl('/rest/v1/profiles'), () =>
      HttpResponse.json(buildProfile({ locale: options.locale ?? 'ro' })),
    ),
  );
  return renderAppRoute(
    step === 'address'
      ? '/check'
      : `/check?step=payment&address=${encodeURIComponent(address)}&lat=${String(lat)}&lng=${String(lng)}${extraSearch}`,
    options,
  );
}

describe('CheckPage', () => {
  it.each(locales)(
    'quotes zero throughout checkout for unlimited access in $locale',
    async (fixture) => {
      const { locale, copy, product, freePrice, standardPrice } = fixture;
      server.use(
        http.get(unlimitedAccessUrl, () => HttpResponse.json([{ user_id: TEST_USER_ID }])),
      );

      await renderCheckout('payment', { auth: signedInAs('user'), locale });

      expect(await screen.findByText(copy.payment.unlimited.description)).toBeVisible();
      expect(screen.getByRole('button', { name: copy.payment.generate })).toBeEnabled();
      const summary = within(screen.getByRole('complementary', { name: product }));
      expect(await summary.findByText(copy.summary.total)).toBeVisible();
      expect(summary.getAllByText(freePrice)).toHaveLength(3);
      expect(summary.queryByText(standardPrice)).not.toBeInTheDocument();
      expect(screen.getByText(stepEyebrow(fixture, 4))).toBeVisible();
      expect(orderBar(fixture).getByText(freePrice)).toBeVisible();
      expect(orderBar(fixture).queryByText(standardPrice)).not.toBeInTheDocument();
    },
  );

  it.each(locales)(
    'keeps the standard price and unavailable payment in $locale',
    async (fixture) => {
      const { locale, copy, product, standardPrice } = fixture;
      let resolveAccess: () => void = () => undefined;
      const access = new Promise<void>((resolve) => {
        resolveAccess = resolve;
      });
      server.use(
        http.get(unlimitedAccessUrl, async () => {
          await access;
          return HttpResponse.json([]);
        }),
      );
      await renderCheckout('payment', { auth: signedInAs('user'), locale });

      expect(screen.getByText(stepEyebrow(fixture, 4))).toBeVisible();
      expect(screen.queryByText(copy.summary.total, { selector: 'dt' })).not.toBeInTheDocument();
      expect(orderBar(fixture).getByText(copy.bar.pending.replace('{{step}}', '4'))).toBeVisible();
      resolveAccess();

      expect(await screen.findByText(copy.payment.comingSoon.title)).toBeVisible();
      const summary = within(screen.getByRole('complementary', { name: product }));
      expect(await summary.findByText(copy.summary.total)).toBeVisible();
      expect(summary.getAllByText(standardPrice)).toHaveLength(3);
      expect(orderBar(fixture).getByText(standardPrice)).toBeVisible();
      expect(screen.queryByRole('button', { name: copy.payment.generate })).not.toBeInTheDocument();
    },
  );

  it('keeps the standard price and sign-in prompt for visitors', async () => {
    await renderCheckout('payment');

    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: ro.check.payment.signedOut.signIn })).toBeVisible();
    const summary = within(screen.getByRole('complementary', { name: roCommon.brand.smartcheck }));
    expect(summary.getByText(ro.check.summary.total)).toBeVisible();
    expect(summary.getAllByText('30 lei')).toHaveLength(3);
    expect(
      screen.queryByRole('button', { name: ro.check.payment.generate }),
    ).not.toBeInTheDocument();
  });

  it('reformats the same checkout price when the language changes', async () => {
    server.use(http.get(unlimitedAccessUrl, () => HttpResponse.json([{ user_id: TEST_USER_ID }])));
    await renderCheckout('payment', { auth: signedInAs('user') });

    const romanian = within(screen.getByRole('complementary', { name: roCommon.brand.smartcheck }));
    expect(await romanian.findAllByText('0 lei')).toHaveLength(3);

    await act(async () => {
      await changeLocale('en');
    });

    const english = within(screen.getByRole('complementary', { name: enCommon.brand.smartcheck }));
    expect(english.getAllByText('RON 0')).toHaveLength(3);
    expect(english.queryByText('0 lei')).not.toBeInTheDocument();
    expect(orderBar(locales[1]).getByText('RON 0')).toBeVisible();
  });

  it('does not quote a total or offer generation when access cannot be checked', async () => {
    server.use(http.get(unlimitedAccessUrl, () => new HttpResponse(null, { status: 500 })));

    await renderCheckout('payment', { auth: signedInAs('user') });

    expect(await screen.findByText(ro.check.payment.accessError)).toBeVisible();
    expect(screen.queryByText(ro.check.summary.total, { selector: 'dt' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: ro.check.payment.generate }),
    ).not.toBeInTheDocument();
  });

  it.each(
    locales.flatMap((fixture) => [
      { ...fixture, access: 'unlimited', price: fixture.freePrice },
      { ...fixture, access: 'standard', price: fixture.standardPrice },
      { ...fixture, access: 'error', price: null },
    ]),
  )('keeps all stages consistent for $access access in $locale', async (fixture) => {
    const { locale, copy, product, access, price } = fixture;
    const report = buildReportRow({ status: 'queued', result: null });
    server.use(
      http.get(unlimitedAccessUrl, () =>
        access === 'error'
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(access === 'unlimited' ? [{ user_id: TEST_USER_ID }] : []),
      ),
      http.get(supabaseUrl('/rest/v1/online_reports'), () => HttpResponse.json([report])),
    );

    const { router } = await renderCheckout('address', { auth: signedInAs('user'), locale });
    const assertNoIncorrectPrice = () => {
      const main = screen.getByRole('main');
      if (access !== 'standard') expect(main).not.toHaveTextContent(/30\s+lei|RON\s+30/);
      if (access !== 'unlimited') expect(main).not.toHaveTextContent(/(?:^|\D)0\s+lei|RON\s+0/);
    };

    const main = within(screen.getByRole('main'));
    expect(await main.findByText(copy.hero.includes.score)).toBeVisible();
    expect(main.getByRole('heading', { level: 1, name: copy.hero.title })).toBeVisible();
    expect(screen.getByText(stepEyebrow(fixture, 1))).toBeVisible();
    assertNoIncorrectPrice();

    for (const [step, number] of [
      ['confirm', 2],
      ['details', 3],
      ['payment', 4],
      ['done', null],
    ] as const) {
      await act(async () => {
        await router.navigate({
          to: '/check',
          search: { ...location, step, report: step === 'done' ? report.id : undefined },
        });
      });

      if (number !== null) expect(screen.getByText(stepEyebrow(fixture, number))).toBeVisible();
      assertNoIncorrectPrice();
      if (step === 'details') {
        expect(
          orderBar(fixture).getByRole('button', { name: copy.bar.continueTo.payment }),
        ).toBeEnabled();
      }
      if (step === 'payment') {
        const summary = within(screen.getByRole('complementary', { name: product }));
        if (price === null) {
          expect(await screen.findByText(copy.payment.accessError)).toBeVisible();
          expect(summary.queryByText(copy.summary.total)).not.toBeInTheDocument();
        } else {
          expect(summary.getAllByText(price)).toHaveLength(3);
        }
      }
      if (step === 'done') expect(await screen.findByText(copy.done.queued)).toBeVisible();
    }
  });

  it('asks for the address before leaving the first step', async () => {
    const { user } = await renderCheckout('address');

    await user.click(await screen.findByRole('button', { name: ro.check.bar.continueTo.confirm }));

    expect(await screen.findByText(roCommon.validation.addressRequired)).toBeVisible();
    expect(screen.getByText(stepEyebrow(locales[0], 1))).toBeVisible();
  });

  it('continues with an address chosen from the search', async () => {
    const { user } = await renderCheckout('address');

    await user.type(
      await screen.findByRole('combobox', { name: ro.check.address.label }),
      'Strada Paris',
    );
    await user.click(await screen.findByRole('option', { name: /Strada Paris 3/ }));
    await user.click(screen.getByRole('button', { name: ro.check.bar.continueTo.confirm }));

    expect(await screen.findByText(stepEyebrow(locales[0], 2))).toBeVisible();
  });

  describe('when the address service does not answer', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('shows the search error after one retry instead of searching forever', async () => {
      let requests = 0;
      server.use(
        http.get(`${env.photonUrl}/api/`, async ({ request }) => {
          if (new URL(request.url).searchParams.get('q') === 'Strada Paris') {
            requests += 1;
          }
          await delay('infinite');
          return HttpResponse.json({ features: [] });
        }),
      );
      const { user } = await renderCheckout('address');

      await user.type(
        await screen.findByRole('combobox', { name: ro.check.address.label }),
        'Strada Paris',
      );
      await waitFor(() => {
        expect(requests).toBe(1);
      });
      expect(screen.queryByText(roCommon.addressPicker.searchSlow)).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(SLOW_SEARCH_MS));
      expect(screen.getByText(roCommon.addressPicker.searchSlow)).toBeVisible();
      await user.tab();
      await act(() => vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS));
      await waitFor(() => {
        expect(requests).toBe(2);
      });
      expect(screen.queryByText(roCommon.addressPicker.searchError)).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS));

      expect(await screen.findByText(roCommon.addressPicker.searchError)).toBeVisible();
      await act(() => vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS * 2));
      expect(requests).toBe(2);
    });

    it('measures the wait from the request, not from the first key', async () => {
      let requests = 0;
      server.use(
        http.get(`${env.photonUrl}/api/`, async ({ request }) => {
          if (new URL(request.url).searchParams.get('q') === 'Strada Paris') {
            requests += 1;
          }
          await delay('infinite');
          return HttpResponse.json({ features: [] });
        }),
      );
      const { user } = await renderCheckout('address');
      const field = await screen.findByRole('combobox', { name: ro.check.address.label });

      for (const letter of 'Strada Paris') {
        await user.type(field, letter);
        await act(() => vi.advanceTimersByTimeAsync(SLOW_SEARCH_MS / 8));
      }
      await waitFor(() => {
        expect(requests).toBe(1);
      });
      await act(() => vi.advanceTimersByTimeAsync(SLOW_SEARCH_MS / 2));
      expect(screen.queryByText(roCommon.addressPicker.searchSlow)).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(SLOW_SEARCH_MS / 2));
      expect(screen.getByText(roCommon.addressPicker.searchSlow)).toBeVisible();
    });

    it('continues with a typed address when the pin address cannot be found', async () => {
      let requests = 0;
      server.use(
        http.get(`${env.photonUrl}/reverse`, async () => {
          requests += 1;
          await delay('infinite');
          return HttpResponse.json({ features: [] });
        }),
        http.get(`${env.photonUrl}/api/`, () => HttpResponse.json({ features: [] })),
      );
      const { user, router } = await renderCheckout('address');

      await user.click(await screen.findByRole('button', { name: STUB_PICK_LABEL }));
      expect(screen.getByText(roCommon.addressPicker.resolving)).toBeVisible();
      await waitFor(() => {
        expect(requests).toBe(1);
      });
      await act(() => vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS));
      await waitFor(() => {
        expect(requests).toBe(2);
      });
      await act(() => vi.advanceTimersByTimeAsync(PHOTON_TIMEOUT_MS));

      expect(await screen.findByText(roCommon.addressPicker.noReverse)).toBeVisible();
      await user.type(
        screen.getByRole('combobox', { name: ro.check.address.label }),
        'Strada Mea 5, Timișoara',
      );
      await user.click(screen.getByRole('button', { name: ro.check.bar.continueTo.confirm }));

      expect(await screen.findByText(stepEyebrow(locales[0], 2))).toBeVisible();
      const [pinLng, pinLat] = mapCanvasStubControl.pickPosition;
      expect(router.state.location.search).toMatchObject({
        address: 'Strada Mea 5, Timișoara',
        lat: pinLat,
        lng: pinLng,
      });
    });
  });

  describe('when the pin moves on the confirmation step', () => {
    const [pinLng, pinLat] = mapCanvasStubControl.pickPosition;

    async function movePinAtConfirm() {
      const view = await renderAppRoute(
        '/check?step=confirm&address=Strada%20Veche%201&lat=45.79&lng=24.15',
      );
      await view.user.click(await screen.findByRole('button', { name: ro.check.confirm.move }));
      await view.user.click(await screen.findByRole('button', { name: STUB_PICK_LABEL }));
      return view;
    }

    it('never keeps the old address at the new pin when going back mid-search', async () => {
      server.use(
        http.get(`${env.photonUrl}/reverse`, async () => {
          await delay('infinite');
          return HttpResponse.json({ features: [] });
        }),
      );
      const { user, router } = await movePinAtConfirm();

      expect(orderBar(locales[0]).getByText(roCommon.addressPicker.resolving)).toBeVisible();
      expect(orderBar(locales[0]).queryByText('Strada Veche 1')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: ro.check.bar.back }));

      const field = await screen.findByRole('combobox', { name: ro.check.address.label });
      expect(field).toHaveValue('');
      expect(screen.getByText(roCommon.addressPicker.typeAddress)).toBeVisible();
      expect(router.state.location.search).toMatchObject({ lat: pinLat, lng: pinLng });
      expect(router.state.location.search).not.toHaveProperty('address', 'Strada Veche 1');

      await user.click(screen.getByRole('button', { name: ro.check.bar.continueTo.confirm }));

      expect(await screen.findByText(roCommon.validation.addressRequired)).toBeVisible();
      expect(screen.queryByText(roCommon.addressPicker.typeAddress)).not.toBeInTheDocument();
      expect(field).toHaveFocus();
      expect(screen.getByText(stepEyebrow(locales[0], 1))).toBeVisible();
    });

    it('keeps the pin and asks for the address after a failed search', async () => {
      server.use(http.get(`${env.photonUrl}/reverse`, () => HttpResponse.error()));
      const { user, router } = await movePinAtConfirm();

      expect(await screen.findByText(roCommon.addressPicker.noReverse)).toBeVisible();
      await user.click(screen.getByRole('button', { name: ro.check.bar.continueTo.details }));
      await user.type(
        await screen.findByRole('combobox', { name: ro.check.address.label }),
        'Strada Mea 5, Timișoara',
      );
      await user.click(screen.getByRole('button', { name: ro.check.bar.continueTo.confirm }));

      expect(await screen.findByText(stepEyebrow(locales[0], 2))).toBeVisible();
      expect(router.state.location.search).toMatchObject({
        address: 'Strada Mea 5, Timișoara',
        lat: pinLat,
        lng: pinLng,
      });
    });
  });

  it.each(['confirm', 'details', 'payment'])(
    'opens the first step with the pin when a link to %s has no address',
    async (step) => {
      await renderAppRoute(`/check?step=${step}&lat=${String(lat)}&lng=${String(lng)}`);

      expect(await screen.findByRole('combobox', { name: ro.check.address.label })).toHaveValue('');
      expect(screen.getByText(stepEyebrow(locales[0], 1))).toBeVisible();
      expect(screen.getByText(roCommon.addressPicker.typeAddress)).toBeVisible();
    },
  );

  it('sums up the declared details in the order bar', async () => {
    await renderCheckout('payment', {}, '&rooms=2&area=54&floor=0&year=1975');

    expect(
      await orderBar(locales[0]).findByText(
        formatList(['2 camere', '54 m²', ro.check.bar.groundFloor, 'din 1975']),
      ),
    ).toBeVisible();
  });
});
