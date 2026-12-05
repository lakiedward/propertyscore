import { screen } from '@testing-library/react';
import type { LngLat } from '@/components/map/map.config';
import { usePinnedAddress } from '@/hooks/use-pinned-address';
import { renderWithProviders } from '@/test/render';
import { AddressPinPicker, type AddressPinPickerLabels } from './address-pin-picker';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const LABELS: AddressPinPickerLabels = {
  label: 'Unde este locuința?',
  placeholder: 'Strada, numărul și orașul',
  empty: (query) => `Nu găsim ${query}`,
  searchError: 'Căutarea nu răspunde',
  locate: 'Folosește locația mea',
  locateError: 'Nu am putut afla locația',
  mapLabel: 'Harta cu pinul',
  mapHint: 'Trage pinul',
  mapError: 'Harta nu se încarcă',
  pinLabel: 'Locuința ta',
  noPin: 'Pune pinul pe hartă',
  coordinates: (lat, lng) => `${lat} / ${lng}`,
  resolving: 'Căutăm adresa',
  noReverse: 'Nicio adresă aici',
  manualHint: 'Poți corecta adresa',
  addressMissing: 'Fără adresă',
};

type HarnessProps = {
  address: string;
  pin: LngLat | null;
};

function Harness({ address, pin }: HarnessProps) {
  const location = usePinnedAddress({ address, pin });
  return (
    <AddressPinPicker
      id="address"
      tone="physical"
      labels={LABELS}
      location={location}
      isAddressInvalid={false}
      isPinInvalid={false}
      describedBy={undefined}
      mapClassName="h-72"
    />
  );
}

describe('AddressPinPicker', () => {
  it('asks for a pin while none is placed', async () => {
    await renderWithProviders(<Harness address="" pin={null} />);

    expect(screen.getByRole('combobox', { name: LABELS.label })).toHaveValue('');
    expect(screen.getByText(LABELS.noPin)).toBeVisible();
    expect(await screen.findByRole('region', { name: LABELS.mapLabel })).toBeInTheDocument();
  });

  it('shows the pinned address with its coordinates', async () => {
    await renderWithProviders(
      <Harness address="Strada Paris 3, Timișoara" pin={[21.22571, 45.75372]} />,
    );

    expect(screen.getByRole('combobox', { name: LABELS.label })).toHaveValue(
      'Strada Paris 3, Timișoara',
    );
    expect(screen.getByText('Strada Paris 3, Timișoara', { selector: 'p' })).toBeVisible();
    expect(screen.getByText('45,75372 / 21,22571')).toBeVisible();
    expect(screen.queryByText(LABELS.noPin)).not.toBeInTheDocument();
  });
});
