import { render, screen } from '@testing-library/react';
import { useActiveTabInView } from './use-active-tab-in-view';

const TABS = ['first', 'last'] as const;

type TabRowProps = {
  active: (typeof TABS)[number];
  shouldAlwaysCenter?: boolean;
};

function TabRow({ active, shouldAlwaysCenter = false }: TabRowProps) {
  const listRef = useActiveTabInView<HTMLDivElement>(active, {
    activeSelector: '[data-state="active"]',
    shouldAlwaysCenter,
  });
  return (
    <div ref={listRef} role="tablist" aria-label="row">
      {TABS.map((tab) => (
        <span key={tab} role="tab" data-state={tab === active ? 'active' : 'inactive'}>
          {tab}
        </span>
      ))}
    </div>
  );
}

function placeTabs() {
  const row = screen.getByRole('tablist');
  const [first, last] = screen.getAllByRole('tab');
  Object.defineProperty(row, 'clientWidth', { configurable: true, value: 200 });
  Object.defineProperties(first, {
    offsetLeft: { configurable: true, value: 0 },
    offsetWidth: { configurable: true, value: 100 },
  });
  Object.defineProperties(last, {
    offsetLeft: { configurable: true, value: 400 },
    offsetWidth: { configurable: true, value: 100 },
  });
  const scrollTo = vi.fn();
  row.scrollTo = scrollTo;
  return scrollTo;
}

describe('useActiveTabInView', () => {
  it('centres the active tab when it is outside the visible row', () => {
    const { rerender } = render(<TabRow active="first" />);
    const scrollTo = placeTabs();

    rerender(<TabRow active="last" />);

    expect(scrollTo).toHaveBeenCalledWith({ left: 350, behavior: 'auto' });
  });

  it('leaves the row alone when the active tab is already visible', () => {
    const { rerender } = render(<TabRow active="last" />);
    const scrollTo = placeTabs();

    rerender(<TabRow active="first" />);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('centres a visible active tab too when asked to always centre', () => {
    const { rerender } = render(<TabRow active="last" shouldAlwaysCenter />);
    const scrollTo = placeTabs();

    rerender(<TabRow active="first" shouldAlwaysCenter />);

    expect(scrollTo).toHaveBeenCalledWith({ left: -50, behavior: 'auto' });
  });
});
