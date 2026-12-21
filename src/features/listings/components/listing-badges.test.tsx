import { screen } from '@testing-library/react';
import enCommon from '@/i18n/locales/en/common.json';
import roCommon from '@/i18n/locales/ro/common.json';
import { renderWithProviders } from '@/test/render';
import { ListingBadges } from './listing-badges';

describe('ListingBadges', () => {
  it('renders nothing when neither product is present', async () => {
    const { container } = await renderWithProviders(
      <ListingBadges listing={{ verification: 'none', has_smart_check: false }} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('renders only Property Fizic when verification is physical without Smart Check', async () => {
    await renderWithProviders(
      <ListingBadges listing={{ verification: 'physical', has_smart_check: false }} />,
    );

    expect(screen.getByText(roCommon.trust.physical)).toBeInTheDocument();
    expect(screen.queryByText(roCommon.trust.smartcheck)).not.toBeInTheDocument();
    expect(screen.queryByText(roCommon.trust.areaReport)).not.toBeInTheDocument();
  });

  it('ignores legacy verification smartcheck when has_smart_check is false', async () => {
    const { container } = await renderWithProviders(
      <ListingBadges listing={{ verification: 'smartcheck', has_smart_check: false }} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('renders the single-line Smart Check pill with one accessible label and no score or action', async () => {
    await renderWithProviders(
      <ListingBadges listing={{ verification: 'none', has_smart_check: true }} />,
    );

    expect(screen.getAllByText(roCommon.trust.smartcheck)).toHaveLength(1);
    const brand = screen.getByText(roCommon.brand.smartcheck);
    const separator = screen.getByText('·');
    const areaReport = screen.getByText(roCommon.trust.areaReport);
    expect(brand).toHaveAttribute('aria-hidden', 'true');
    expect(separator).toHaveAttribute('aria-hidden', 'true');
    expect(areaReport).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByText(roCommon.brand.wordmark.smartcheck.mark)).not.toBeInTheDocument();
    expect(screen.queryByText(/scor|[0-9]/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('renders Property Fizic before Smart Check and drops only Smart Check on withdrawal', async () => {
    const { rerender } = await renderWithProviders(
      <ListingBadges listing={{ verification: 'physical', has_smart_check: true }} />,
    );

    const physical = screen.getByText(roCommon.trust.physical);
    const smart = screen.getByText(roCommon.trust.smartcheck);
    expect(physical.compareDocumentPosition(smart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    rerender(<ListingBadges listing={{ verification: 'physical', has_smart_check: false }} />);

    expect(screen.getByText(roCommon.trust.physical)).toBeInTheDocument();
    expect(screen.queryByText(roCommon.trust.smartcheck)).not.toBeInTheDocument();
    expect(screen.queryByText(roCommon.trust.areaReport)).not.toBeInTheDocument();
  });

  it('renders the English Smart Check pill text and accessible label', async () => {
    await renderWithProviders(
      <ListingBadges listing={{ verification: 'none', has_smart_check: true }} />,
      { locale: 'en' },
    );

    expect(screen.getAllByText(enCommon.trust.smartcheck)).toHaveLength(1);
    expect(screen.getByText(enCommon.brand.smartcheck)).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('·')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText(enCommon.trust.areaReport)).toHaveAttribute('aria-hidden', 'true');
  });
});
