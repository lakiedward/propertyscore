import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { env } from '@/config/env';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/inspections.json';
import { STUB_PICK_LABEL } from '@/test/mocks/map-canvas-control';
import { signedInAs, signedOut } from '@/test/factories/auth';
import {
  bookablePropertiesResponse,
  slotsResponse,
  TIMISOARA_ID,
} from '@/test/msw/handlers/inspections';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { plainText } from '@/test/plain-text';
import { renderAppRoute } from '@/test/render';
import { useBookingStore } from '../booking.store';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const PROPERTY = {
  property_id: 'p1000000-0000-4000-8000-000000000001',
  listing_id: null,
  address_text: 'Str. Paris 3, ap. 9',
  city_id: TIMISOARA_ID,
  city_name: 'Timișoara',
  latitude: 45.75,
  longitude: 21.22,
  property_type: 'apartment',
  area_m2: 62,
  year_built: 1962,
  floor: 2,
  building_floors: 4,
  rooms: null,
  photo_path: null,
  last_inspection_at: null,
  listing_price: null,
  listing_currency: null,
  listing_status: null,
  listing_transaction: null,
};

const HOME = {
  addressText: 'Str. Paris 3, ap. 9',
  cityId: TIMISOARA_ID,
  latitude: 45.75,
  longitude: 21.22,
  propertyType: 'apartment',
  areaM2: 62,
  yearBuilt: 1962,
  floor: 2,
  buildingFloors: 4,
} as const;

const REPORT_ID = 'd1000000-0000-4000-8000-000000000099';
const USER_ID = signedInAs('user').user?.id ?? '';
const REPORT_HOME = {
  address_text: 'Str. Arieș 9, Timișoara',
  latitude: 45.74,
  longitude: 21.21,
};

function tomorrowAt(hour: number, minute: number) {
  const date = new Date();
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + 1,
    hour,
    minute,
  ).toISOString();
}

function continueTo(step: keyof typeof ro.booking.summary.continueTo) {
  return screen.getByRole('button', { name: ro.booking.summary.continueTo[step] });
}

describe('BookingPage', { timeout: 20_000 }, () => {
  beforeEach(() => {
    sessionStorage.clear();
    useBookingStore.getState().reset();
    useBookingStore.getState().claimFor(USER_ID);
  });

  it('asks a signed-out visitor to sign in and come back', async () => {
    await renderAppRoute('/inspection', { auth: signedOut });

    const main = await screen.findByRole('main');
    const signIn = await within(main).findByRole('link', {
      name: ro.booking.requester.signIn.login,
    });
    expect(signIn).toHaveAttribute('href', '/login?redirect=%2Finspection');
    expect(continueTo('home')).toBeDisabled();
  });

  it('brings a signed-out report owner back to the report prefill after signing in', async () => {
    await renderAppRoute(`/inspection?report=${REPORT_ID}`, { auth: signedOut });

    const main = await screen.findByRole('main');
    const returnPath = encodeURIComponent(`/inspection?report=${REPORT_ID}`);
    expect(
      await within(main).findByRole('link', { name: ro.booking.requester.signIn.login }),
    ).toHaveAttribute('href', `/login?redirect=${returnPath}`);
    expect(
      within(main).getByRole('link', { name: ro.booking.requester.signIn.signUp }),
    ).toHaveAttribute('href', `/sign-up?redirect=${returnPath}`);
  });

  it('prefills the home step from a chosen property', async () => {
    server.use(bookablePropertiesResponse([PROPERTY]));
    const { user } = await renderAppRoute('/inspection', { auth: signedInAs('user') });

    const picker = await screen.findByRole('radiogroup', { name: ro.booking.home.groupLabel });
    await user.click(within(picker).getByRole('radio', { name: /Str\. Paris 3/ }));
    await user.click(continueTo('home'));

    expect(await screen.findByRole('combobox', { name: ro.booking.address.label })).toHaveValue(
      'Str. Paris 3, ap. 9',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('starts a new home from the address and pin of an own Smart Check report', async () => {
    useBookingStore.getState().chooseHome({ kind: 'new' }, null);
    useBookingStore.getState().saveHome({ ...HOME, addressText: 'Str. Veche 1' });
    let ownerFilter: string | null = null;
    server.use(
      http.get(supabaseUrl('/rest/v1/online_reports'), ({ request }) => {
        ownerFilter = new URL(request.url).searchParams.get('owner_id');
        return HttpResponse.json(REPORT_HOME);
      }),
    );
    const { user, router } = await renderAppRoute(`/inspection?report=${REPORT_ID}`, {
      auth: signedInAs('user'),
    });

    const picker = await screen.findByRole('radiogroup', { name: ro.booking.home.groupLabel });
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ step: 1 });
    });
    expect(
      within(picker).getByRole('radio', { name: new RegExp(ro.booking.home.new.title, 'u') }),
    ).toBeChecked();
    await user.click(continueTo('home'));

    expect(await screen.findByRole('combobox', { name: ro.booking.address.label })).toHaveValue(
      'Str. Arieș 9, Timișoara',
    );
    expect(useBookingStore.getState().prefill).toEqual(
      expect.objectContaining({
        pin: { lng: 21.21, lat: 45.74 },
        areaM2: '',
        yearBuilt: '',
      }),
    );
    expect(ownerFilter).toBe(`eq.${USER_ID}`);
  });

  it('waits for a slow report before letting the visitor continue with an old draft', async () => {
    useBookingStore.getState().chooseHome({ kind: 'new' }, null);
    useBookingStore.getState().saveHome({ ...HOME, addressText: 'Str. Veche 1' });
    let respond: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => {
      respond = resolve;
    });
    server.use(
      http.get(supabaseUrl('/rest/v1/online_reports'), async () => {
        await answered;
        return HttpResponse.json(REPORT_HOME);
      }),
    );
    const { user, router } = await renderAppRoute(`/inspection?report=${REPORT_ID}`, {
      auth: signedInAs('user'),
    });

    await waitFor(() => {
      expect(screen.queryByRole('radiogroup', { name: ro.booking.home.groupLabel })).toBeNull();
    });
    expect(
      screen.queryByRole('button', { name: ro.booking.summary.continueTo.home }),
    ).not.toBeInTheDocument();

    respond();
    await screen.findByRole('radiogroup', { name: ro.booking.home.groupLabel });
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ step: 1 });
    });
    await user.click(continueTo('home'));

    expect(await screen.findByRole('combobox', { name: ro.booking.address.label })).toHaveValue(
      REPORT_HOME.address_text,
    );
  });

  it('drops the draft of another account signed in on the same tab', async () => {
    useBookingStore.getState().claimFor('a0000000-0000-4000-8000-000000000999');
    useBookingStore.getState().startNewHome({
      addressText: REPORT_HOME.address_text,
      cityId: '',
      pin: { lng: REPORT_HOME.longitude, lat: REPORT_HOME.latitude },
      propertyType: 'apartment',
      areaM2: '',
      yearBuilt: '',
      floor: '',
      buildingFloors: '',
    });
    const { router } = await renderAppRoute('/inspection?step=2', { auth: signedInAs('user') });

    await screen.findByRole('radiogroup', { name: ro.booking.home.groupLabel });
    expect(router.state.location.search).toEqual({ step: 1 });
    expect(useBookingStore.getState()).toEqual(
      expect.objectContaining({ ownerId: USER_ID, choice: null, prefill: null }),
    );
  });

  it('opens the booking without a prefill when the report is not readable', async () => {
    server.use(http.get(supabaseUrl('/rest/v1/online_reports'), () => HttpResponse.json(null)));
    const { router } = await renderAppRoute(`/inspection?report=${REPORT_ID}`, {
      auth: signedInAs('user'),
    });

    await screen.findByRole('radiogroup', { name: ro.booking.home.groupLabel });
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ step: 1 });
    });
    expect(useBookingStore.getState().prefill).toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stops at an address outside the covered cities', async () => {
    useBookingStore.getState().chooseHome({ kind: 'new' }, null);
    useBookingStore.getState().saveHome({ ...HOME, latitude: 47.5, longitude: 23.0 });
    await renderAppRoute('/inspection?step=2', { auth: signedInAs('user') });

    expect(await screen.findByText(roCommon.addressPicker.outsideTitle)).toBeVisible();
    expect(screen.queryByText(ro.booking.details.title)).not.toBeInTheDocument();
  });

  it('stops in a covered city without inspectors', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/inspection_cities'), () =>
        HttpResponse.json([
          {
            id: TIMISOARA_ID,
            slug: 'timisoara',
            name: 'Timișoara',
            latitude: 45.7558,
            longitude: 21.229,
            has_inspectors: false,
          },
        ]),
      ),
    );
    useBookingStore.getState().chooseHome({ kind: 'new' }, null);
    useBookingStore.getState().saveHome(HOME);
    await renderAppRoute('/inspection?step=2', { auth: signedInAs('user') });

    expect(
      await screen.findByText(ro.booking.address.noCoverage.title.replace('{{city}}', 'Timișoara')),
    ).toBeVisible();
    expect(screen.queryByText(ro.booking.details.title)).not.toBeInTheDocument();
  });

  it('leads to the missing area when the address is good', async () => {
    useBookingStore.getState().chooseHome({ kind: 'new' }, null);
    const { user } = await renderAppRoute('/inspection?step=2', { auth: signedInAs('user') });

    await user.click(await screen.findByRole('button', { name: STUB_PICK_LABEL }));
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: ro.booking.address.label })).not.toHaveValue('');
    });
    await user.click(continueTo('date'));

    const area = screen.getByRole('textbox', { name: ro.booking.details.area });
    await waitFor(() => {
      expect(area).toHaveFocus();
    });
    expect(area).toBeInvalid();
  });

  it('leads to the address field when the pin is missing', async () => {
    useBookingStore.getState().chooseHome({ kind: 'new' }, null);
    const { user } = await renderAppRoute('/inspection?step=2', { auth: signedInAs('user') });

    const field = await screen.findByRole('combobox', { name: ro.booking.address.label });
    await user.type(field, 'Strada Mea 5');
    await user.click(continueTo('date'));

    expect(await screen.findByText(roCommon.validation.pinRequired)).toBeVisible();
    expect(field).toHaveFocus();
  });

  it('waits for the address of a moved pin before saving the home', async () => {
    server.use(http.get(`${env.photonUrl}/reverse`, () => new Promise<never>(() => undefined)));
    useBookingStore.getState().chooseHome({ kind: 'new' }, null);
    useBookingStore.getState().saveHome(HOME);
    const { user } = await renderAppRoute('/inspection?step=2', { auth: signedInAs('user') });

    await user.click(await screen.findByRole('button', { name: STUB_PICK_LABEL }));
    await user.click(continueTo('date'));

    expect(screen.getByText(roCommon.addressPicker.resolving)).toBeVisible();
    expect(useBookingStore.getState().home?.latitude).toBe(HOME.latitude);
    expect(
      screen.queryByRole('button', { name: ro.booking.summary.continueTo.access }),
    ).not.toBeInTheDocument();
  });

  it('picks the first free hour on the date step', async () => {
    useBookingStore.getState().chooseHome({ kind: 'new' }, null);
    useBookingStore.getState().saveHome(HOME);
    server.use(
      slotsResponse([
        { starts_at: tomorrowAt(8, 0), working: 1, free: 0 },
        { starts_at: tomorrowAt(9, 30), working: 1, free: 1 },
      ]),
    );
    const { user } = await renderAppRoute('/inspection?step=3', { auth: signedInAs('user') });

    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(ro.booking.date.firstFree.split('{{')[0] ?? ''),
      }),
    );

    expect(useBookingStore.getState().startsAt).toBe(tomorrowAt(9, 30));
    expect(continueTo('access')).toBeEnabled();
  });

  it('books with the reviewed details once the terms are accepted', async () => {
    let payload: unknown;
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/book_inspection'), async ({ request }) => {
        payload = await request.json();
        return HttpResponse.json({ id: 'd1', number: 1099 });
      }),
    );
    const store = useBookingStore.getState();
    store.chooseHome({ kind: 'property', propertyId: PROPERTY.property_id, listingId: null }, null);
    store.saveHome(HOME);
    store.pickStart(tomorrowAt(9, 30));
    store.saveAccess({ mode: 'self', name: null, phone: null, tags: ['intercom'], notes: null });
    const { user } = await renderAppRoute('/inspection?step=5', { auth: signedInAs('user') });

    const submit = await screen.findByRole('button', {
      name: new RegExp(ro.booking.payment.submit),
    });
    await user.click(submit);
    expect(payload).toBeUndefined();
    expect(screen.getByText(roCommon.validation.termsRequired)).toBeInTheDocument();
    expect(screen.queryByText(ro.booking.payment.tellOpener)).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: plainText(ro.booking.payment.terms) }));
    await user.click(submit);

    await waitFor(() => {
      expect(payload).toMatchObject({
        p_property_id: PROPERTY.property_id,
        p_city_id: TIMISOARA_ID,
        p_starts_at: tomorrowAt(9, 30),
        p_access_mode: 'self',
        p_access_tags: ['intercom'],
        p_payment_method: 'card',
      });
    });
  });

  it('sends the visitor back to the date step when the hour was just taken', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/book_inspection'), () =>
        HttpResponse.json({ code: 'P0001', message: 'slot_taken', details: null }, { status: 400 }),
      ),
      slotsResponse([{ starts_at: tomorrowAt(11, 0), working: 1, free: 1 }]),
    );
    const store = useBookingStore.getState();
    store.chooseHome({ kind: 'new' }, null);
    store.saveHome(HOME);
    store.pickStart(tomorrowAt(9, 30));
    store.saveAccess({ mode: 'self', name: null, phone: null, tags: [], notes: null });
    const { user } = await renderAppRoute('/inspection?step=5', { auth: signedInAs('user') });

    await user.click(
      await screen.findByRole('checkbox', { name: plainText(ro.booking.payment.terms) }),
    );
    await user.click(screen.getByRole('button', { name: new RegExp(ro.booking.payment.submit) }));

    expect(await screen.findByText(ro.booking.date.taken.title)).toBeInTheDocument();
    expect(useBookingStore.getState().startsAt).toBeNull();
  });

  it('reminds the client to tell the person who opens, and opens the terms in a new tab', async () => {
    server.use(bookablePropertiesResponse([]));
    const store = useBookingStore.getState();
    store.chooseHome({ kind: 'new' }, null);
    store.saveHome(HOME);
    store.pickStart(tomorrowAt(9, 30));
    store.saveAccess({
      mode: 'other',
      name: 'Ion Exemplu',
      phone: '0722000000',
      tags: [],
      notes: null,
    });
    await renderAppRoute('/inspection?step=5', { auth: signedInAs('user') });

    expect(await screen.findByText(ro.booking.payment.tellOpener)).toBeInTheDocument();
    const [terms] = screen
      .getAllByRole('link', { name: 'Termenii și condițiile' })
      .filter((link) => link.getAttribute('target') === '_blank');
    expect(terms).toHaveAttribute('href', '/terms');
  });
});
