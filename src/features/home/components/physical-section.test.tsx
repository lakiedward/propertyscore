import { screen } from '@testing-library/react';
import roHome from '@/i18n/locales/ro/home.json';
import { renderWithProviders } from '@/test/render';
import { PhysicalSection } from './physical-section';

const journey = roHome.physical.journey;

describe('PhysicalSection', () => {
  it('shows the seller steps when the role changes', async () => {
    const { user } = await renderWithProviders(<PhysicalSection />);
    expect(screen.getByText(journey.steps.buyer.start.title)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: journey.roles.seller }));

    expect(screen.getByText(journey.steps.seller.visit.title)).toBeInTheDocument();
    expect(screen.queryByText(journey.steps.buyer.start.title)).not.toBeInTheDocument();
  });
});
