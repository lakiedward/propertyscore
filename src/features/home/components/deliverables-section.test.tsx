import { screen, within } from '@testing-library/react';
import roHome from '@/i18n/locales/ro/home.json';
import { stubMatchMedia } from '@/test/mocks/match-media';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const tabs = roHome.deliverables.tabs;

function deliverableTabs() {
  return screen.findByRole('tablist', { name: roHome.deliverables.tabsLabel });
}

describe('DeliverablesSection', { timeout: 20_000 }, () => {
  it('shows the short tab labels on phones', async () => {
    stubMatchMedia(true);
    await renderAppRoute('/');
    const list = await deliverableTabs();

    for (const tab of [tabs.report, tabs.zone, tabs.visual]) {
      expect(within(list).getByRole('tab', { name: new RegExp(tab.short) })).toBeInTheDocument();
    }
    expect(within(list).queryByText(tabs.zone.text)).not.toBeInTheDocument();
  });

  it('shows the full tab text on wider screens', async () => {
    await renderAppRoute('/');
    const list = await deliverableTabs();

    expect(within(list).getByText(tabs.zone.text)).toBeInTheDocument();
    expect(within(list).queryByText(tabs.zone.short)).not.toBeInTheDocument();
  });
});
