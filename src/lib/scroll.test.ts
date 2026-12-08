import { revealIfScrolledPast } from './scroll';

function elementAt(top: number) {
  const element = document.createElement('div');
  element.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: top, width: 100, height: 40 });
  const scrollIntoView = vi.fn();
  element.scrollIntoView = scrollIntoView;
  return { element, scrollIntoView };
}

describe('revealIfScrolledPast', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 0;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('brings back an element whose top has scrolled above the screen', () => {
    const { element, scrollIntoView } = elementAt(-120);

    revealIfScrolledPast(element);

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('leaves an element that is still on screen', () => {
    const { element, scrollIntoView } = elementAt(80);

    revealIfScrolledPast(element);

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('does nothing without an element', () => {
    expect(() => {
      revealIfScrolledPast(null);
    }).not.toThrow();
  });
});
