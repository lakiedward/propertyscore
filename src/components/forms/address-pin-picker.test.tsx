import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { env } from '@/config/env';
import type { LngLat } from '@/components/map/map.config';
import { useAddressPinPickerLabels } from '@/hooks/use-address-pin-picker-labels';
import { usePinnedAddress } from '@/hooks/use-pinned-address';
import enCommon from '@/i18n/locales/en/common.json';
import roCommon from '@/i18n/locales/ro/common.json';
import roSmartCheck from '@/i18n/locales/ro/smartCheck.json';
import { STUB_PICK_LABEL } from '@/test/mocks/map-canvas-control';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { AddressPinPicker } from './address-pin-picker';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const copy = roCommon.addressPicker;
const own = roSmartCheck.check.address;
const PIN: LngLat = [21.22571, 45.75372];

type HarnessProps = {
  address: string;
  pin: LngLat | null;
  addressError?: string;
  pinError?: string;
};

function Harness({ address, pin, addressError, pinError }: HarnessProps) {
  const labels = useAddressPinPickerLabels({ label: own.label, manualHint: own.manualHint });
  const location = usePinnedAddress({ address, pin });
  return (
    <AddressPinPicker
      id="address"
      tone="physical"
      labels={labels}
      location={location}
      addressError={addressError}
      pinError={pinError}
      mapClassName="h-72"
    />
  );
}

describe('AddressPinPicker', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'geolocation');
  });

  it('asks for a pin while none is placed', async () => {
    await renderWithProviders(<Harness address="" pin={null} />);

    expect(screen.getByRole('combobox', { name: own.label })).toHaveValue('');
    expect(screen.getByText(copy.noPin)).toBeVisible();
    expect(await screen.findByRole('region', { name: copy.mapLabel })).toBeInTheDocument();
  });

  it('shows the pinned address with its coordinates', async () => {
    await renderWithProviders(
      <Harness address="Strada Paris 3, Timișoara" pin={[21.22571, 45.75372]} />,
    );

    expect(screen.getByRole('combobox', { name: own.label })).toHaveValue(
      'Strada Paris 3, Timișoara',
    );
    expect(screen.getByText('Strada Paris 3, Timișoara', { selector: 'p' })).toBeVisible();
    expect(screen.getByText('45,75372, 21,22571')).toBeVisible();
    expect(screen.queryByText(copy.noPin)).not.toBeInTheDocument();
  });

  it('places the pin of an address chosen from the search', async () => {
    const { user } = await renderWithProviders(<Harness address="" pin={null} />);

    await user.type(screen.getByRole('combobox', { name: own.label }), 'Strada Paris');
    await user.click(await screen.findByRole('option', { name: /Strada Paris 3/ }));

    expect(screen.getByRole('combobox', { name: own.label })).toHaveValue(
      'Strada Paris 3, Timișoara',
    );
    expect(screen.getByText('Strada Paris 3, Timișoara', { selector: 'p' })).toBeVisible();
  });

  it('finds the address of a point picked on the map', async () => {
    const { user } = await renderWithProviders(<Harness address="" pin={null} />);

    await user.click(await screen.findByRole('button', { name: STUB_PICK_LABEL }));

    expect(await screen.findByText('Strada Paris 3, Timișoara', { selector: 'p' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: own.label })).toHaveValue(
      'Strada Paris 3, Timișoara',
    );
  });

  it.each([
    { locale: 'ro' as const, pin: null, text: copy.searchError },
    { locale: 'ro' as const, pin: PIN, text: copy.searchErrorWithPin },
    { locale: 'en' as const, pin: null, text: enCommon.addressPicker.searchError },
    { locale: 'en' as const, pin: PIN, text: enCommon.addressPicker.searchErrorWithPin },
  ])('says "$text" when the search fails', async ({ locale, pin, text }) => {
    server.use(http.get(`${env.photonUrl}/api/`, () => HttpResponse.error()));
    const { user } = await renderWithProviders(<Harness address="" pin={pin} />, { locale });

    await user.type(screen.getByRole('combobox', { name: own.label }), 'Strada Mea 5');

    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByRole('combobox', { name: own.label })).toHaveAccessibleDescription(text);
  });

  it('links the hint for a pin without an address to the field', async () => {
    await renderWithProviders(<Harness address="" pin={PIN} />);

    expect(screen.getByRole('combobox', { name: own.label })).toHaveAccessibleDescription(
      copy.typeAddress,
    );
  });

  it('puts the address error in place of the hint', async () => {
    await renderWithProviders(
      <Harness address="" pin={PIN} addressError={roCommon.validation.addressRequired} />,
    );

    const field = screen.getByRole('combobox', { name: own.label });
    expect(screen.queryByText(copy.typeAddress)).not.toBeInTheDocument();
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription(roCommon.validation.addressRequired);
  });

  it('links the pin error to the field without marking the address as wrong', async () => {
    await renderWithProviders(
      <Harness address="Strada Mea 5" pin={null} pinError={roCommon.validation.pinRequired} />,
    );

    const field = screen.getByRole('combobox', { name: own.label });
    expect(field).toBeValid();
    expect(field).toHaveAccessibleDescription(roCommon.validation.pinRequired);
  });

  it('announces a failed pin lookup once', async () => {
    server.use(http.get(`${env.photonUrl}/reverse`, () => HttpResponse.error()));
    const { user } = await renderWithProviders(<Harness address="" pin={null} />);

    await user.click(await screen.findByRole('button', { name: STUB_PICK_LABEL }));

    expect(await screen.findByText(copy.noReverse)).toBeVisible();
    expect(screen.getByText(copy.typeAddress)).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });
  });

  it('says when the location cannot be read', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: PositionCallback, failure: PositionErrorCallback) => {
          failure({
            code: 1,
            message: 'denied',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          });
        },
      },
    });
    const { user } = await renderWithProviders(<Harness address="" pin={null} />);

    await user.click(screen.getByRole('button', { name: copy.locate }));

    expect(screen.getByText(copy.locateError)).toBeVisible();
  });
});
