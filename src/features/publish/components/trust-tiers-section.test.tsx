import { screen } from '@testing-library/react';
import roCommon from '@/i18n/locales/ro/common.json';
import roPublish from '@/i18n/locales/ro/publish.json';
import { controllableMatchMedia } from '@/test/mocks/match-media';
import { renderWithProviders } from '@/test/render';
import { TrustTiersSection } from './trust-tiers-section';

const TIERS = roPublish.tiers;

describe('TrustTiersSection', () => {
  it('shows the three tier cards side by side without tabs on wide screens', async () => {
    await renderWithProviders(<TrustTiersSection />);

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByText(TIERS.plain.text)).toBeInTheDocument();
    expect(screen.getByText(TIERS.smartCheck.text)).toBeInTheDocument();
    expect(screen.getByText(TIERS.physical.text)).toBeInTheDocument();
  });

  it('shows one tier card at a time behind pill tabs on narrower screens', async () => {
    vi.stubGlobal('matchMedia', controllableMatchMedia(true).matchMedia);
    onTestFinished(() => {
      vi.stubGlobal('matchMedia', controllableMatchMedia(false).matchMedia);
    });
    const { user } = await renderWithProviders(<TrustTiersSection />);

    expect(screen.getByRole('tablist', { name: TIERS.tabsLabel })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: TIERS.plain.name })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText(TIERS.plain.text)).toBeVisible();
    expect(screen.queryByText(TIERS.physical.text)).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: roCommon.brand.physical }));

    expect(screen.getByText(TIERS.physical.text)).toBeVisible();
    expect(screen.queryByText(TIERS.plain.text)).not.toBeInTheDocument();
  });
});
