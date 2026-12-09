import { screen } from '@testing-library/react';
import roCommon from '@/i18n/locales/ro/common.json';
import roHome from '@/i18n/locales/ro/home.json';
import { controllableMatchMedia } from '@/test/mocks/match-media';
import { renderWithProviders } from '@/test/render';
import { PricingSection } from './pricing-section';

const physicalSummary = roHome.pricing.physical.summary.replace(
  '{{smartCheck}}',
  roCommon.brand.smartcheck,
);

describe('PricingSection', () => {
  it('shows both price cards side by side without a switch on wider screens', async () => {
    await renderWithProviders(<PricingSection />);

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByText(physicalSummary)).toBeInTheDocument();
    expect(screen.getByText(roHome.pricing.smartCheck.summary)).toBeInTheDocument();
  });

  it('shows one price card at a time behind a switch on phones', async () => {
    vi.stubGlobal('matchMedia', controllableMatchMedia(true).matchMedia);
    onTestFinished(() => {
      vi.stubGlobal('matchMedia', controllableMatchMedia(false).matchMedia);
    });
    const { user } = await renderWithProviders(<PricingSection />);

    expect(screen.getByRole('tablist', { name: roHome.pricing.switchLabel })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: roCommon.brand.physical })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText(physicalSummary)).toBeVisible();
    expect(screen.queryByText(roHome.pricing.smartCheck.summary)).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: roCommon.brand.smartcheck }));

    expect(screen.getByText(roHome.pricing.smartCheck.summary)).toBeVisible();
    expect(screen.queryByText(physicalSummary)).not.toBeInTheDocument();
  });
});
