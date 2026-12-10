import { screen } from '@testing-library/react';
import roHome from '@/i18n/locales/ro/home.json';
import { renderWithProviders } from '@/test/render';
import { ZoneReportTiles } from './zone-report-tiles';

const report = roHome.smartCheck.report;

describe('ZoneReportTiles', () => {
  it('shows every category with its description and its decorative illustrations', async () => {
    const { container } = await renderWithProviders(<ZoneReportTiles />);

    expect(screen.getByRole('heading', { level: 3, name: report.title })).toBeInTheDocument();
    for (const description of Object.values(report.tiles)) {
      expect(screen.getByText(description)).toBeInTheDocument();
    }
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- the illustrations are decorative and have no role to query
    const illustrations = container.querySelectorAll('svg[viewBox="0 0 96 96"]');
    expect(illustrations).toHaveLength(8);
    for (const illustration of illustrations) {
      // eslint-disable-next-line testing-library/no-node-access -- checks the decorative wrapper hides the drawing
      expect(illustration.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });
});
