import { fireEvent, screen } from '@testing-library/react';
import roCommon from '@/i18n/locales/ro/common.json';
import roHome from '@/i18n/locales/ro/home.json';
import { renderWithProviders } from '@/test/render';
import { PackageBundle } from './package-bundle';

const showSlide = roHome.deliverables.bundle.showSlide;

function slideButton(name: string) {
  return screen.getByRole('button', { name: showSlide.replace('{{name}}', name) });
}

function track() {
  const physical = screen.getByRole('group', { name: roCommon.brand.physical });
  // eslint-disable-next-line testing-library/no-node-access -- the slide track has no role of its own
  const element = physical.parentElement;
  if (!element) {
    throw new Error('expected the slide track');
  }
  return element;
}

describe('PackageBundle', () => {
  it('marks the first product as the slide shown', async () => {
    await renderWithProviders(<PackageBundle />);

    expect(slideButton(roCommon.brand.physical)).toHaveAttribute('aria-current', 'true');
    expect(slideButton(roCommon.brand.smartcheck)).toHaveAttribute('aria-current', 'false');
  });

  it('scrolls the track to a product when its dot is pressed', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    onTestFinished(() => {
      scrollIntoView.mockRestore();
    });
    const { user } = await renderWithProviders(<PackageBundle />);

    await user.click(slideButton(roCommon.brand.smartcheck));

    expect(scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ inline: 'start', block: 'nearest' }),
    );
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(
      screen.getByRole('group', { name: roCommon.brand.smartcheck }),
    );
  });

  it('moves the current dot when the track is swiped past the middle', async () => {
    await renderWithProviders(<PackageBundle />);
    const slides = track();
    Object.defineProperties(slides, {
      scrollWidth: { configurable: true, value: 600 },
      clientWidth: { configurable: true, value: 300 },
      scrollLeft: { configurable: true, value: 250 },
    });

    fireEvent.scroll(slides);

    expect(slideButton(roCommon.brand.smartcheck)).toHaveAttribute('aria-current', 'true');
  });
});
