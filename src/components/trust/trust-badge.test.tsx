import { screen } from '@testing-library/react';
import roCommon from '@/i18n/locales/ro/common.json';
import { renderWithProviders } from '@/test/render';
import { TrustBadge } from './trust-badge';

const trust = roCommon.trust;

describe('TrustBadge', () => {
  it('names a physical check', async () => {
    await renderWithProviders(<TrustBadge kind="physical" />);

    expect(screen.getByText(trust.physical)).toBeInTheDocument();
    expect(screen.getByText(roCommon.brand.wordmark.physical.mark)).toBeInTheDocument();
  });

  it('names a listing without a report', async () => {
    await renderWithProviders(<TrustBadge kind="none" />);

    expect(screen.getByText(trust.none)).toBeInTheDocument();
    expect(screen.getByText(trust.noneShort)).toBeInTheDocument();
  });

  it('announces only the existence of the report', async () => {
    await renderWithProviders(<TrustBadge kind="online" />);
    expect(screen.getByText(trust.smartcheck)).toBeInTheDocument();
    expect(screen.queryByText(/scor|[0-9]/i)).not.toBeInTheDocument();
  });
});
