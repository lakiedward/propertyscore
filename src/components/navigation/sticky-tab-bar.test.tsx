import { render, screen } from '@testing-library/react';
import { StickyTabBar } from './sticky-tab-bar';

describe('StickyTabBar', () => {
  it('renders its content in a bar that sticks under the header and bleeds to the screen edge', () => {
    render(
      <StickyTabBar aria-label="tabs" role="region">
        <button type="button">first</button>
      </StickyTabBar>,
    );

    const bar = screen.getByRole('region', { name: 'tabs' });
    expect(bar).toHaveClass('sticky', 'top-header', 'page-bleed', 'sm:static');
    expect(screen.getByRole('button', { name: 'first' })).toBeInTheDocument();
  });

  it('keeps the page padding when its parent already bleeds and stays sticky up to 820px', () => {
    render(<StickyTabBar aria-label="tabs" role="region" isBleeding={false} until="w820" />);

    const bar = screen.getByRole('region', { name: 'tabs' });
    expect(bar).toHaveClass('page-gutter-x', 'w820:static');
    expect(bar).not.toHaveClass('page-bleed');
  });
});
