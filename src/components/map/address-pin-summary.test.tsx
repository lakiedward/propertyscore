import { screen } from '@testing-library/react';
import roCommon from '@/i18n/locales/ro/common.json';
import { renderWithProviders } from '@/test/render';
import { AddressPinSummary, type AddressPinSummaryLabels } from './address-pin-summary';

const copy = roCommon.addressPicker;

const LABELS: AddressPinSummaryLabels = {
  coordinates: (lat, lng) => `${lat} / ${lng}`,
  resolving: copy.resolving,
  noReverse: copy.noReverse,
  manualHint: 'Poți corecta adresa',
  addressMissing: copy.addressMissing,
};

const PIN: [number, number] = [21.22571, 45.75372];

describe('AddressPinSummary', () => {
  it('shows the address found for the pin with its coordinates', async () => {
    await renderWithProviders(
      <AddressPinSummary
        tone="physical"
        labels={LABELS}
        address="Strada Paris 3, Timișoara"
        pin={PIN}
        reverseState="idle"
      />,
    );

    expect(screen.getByText('Strada Paris 3, Timișoara')).toBeVisible();
    expect(screen.getByText('45,75372 / 21,22571')).toBeVisible();
    expect(screen.getByText(LABELS.manualHint)).toBeVisible();
  });

  it('says the address is being looked up', async () => {
    await renderWithProviders(
      <AddressPinSummary
        tone="smartcheck"
        labels={LABELS}
        address="Strada Veche 1"
        pin={PIN}
        reverseState="resolving"
      />,
    );

    expect(screen.getByText(copy.resolving)).toBeVisible();
    expect(screen.queryByText('Strada Veche 1')).not.toBeInTheDocument();
  });

  it.each(['notFound', 'failed'] as const)(
    'asks for the address by hand when the lookup is %s',
    async (reverseState) => {
      await renderWithProviders(
        <AddressPinSummary
          tone="physical"
          labels={LABELS}
          address=""
          pin={PIN}
          reverseState={reverseState}
        />,
      );

      expect(screen.getByText(copy.addressMissing)).toBeVisible();
      expect(screen.getByText(copy.noReverse)).toBeVisible();
    },
  );
});
