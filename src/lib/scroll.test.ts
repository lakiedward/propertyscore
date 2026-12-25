import { revealIfScrolledPast, scrollAgainIfAlreadyThere } from './scroll';

function elementAt(top: number) {
  const element = document.createElement('div');
  element.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: top, width: 100, height: 40 });
  const scrollIntoView = vi.fn();
  element.scrollIntoView = scrollIntoView;
  return { element, scrollIntoView };
}

describe('revealIfScrolledPast', () => {
  beforeEach(() => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0);
      return 0;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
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

  it('brings back an element hidden under the sticky header', () => {
    document.documentElement.style.scrollPaddingTop = '76px';
    onTestFinished(() => {
      document.documentElement.style.scrollPaddingTop = '';
    });
    const { element, scrollIntoView } = elementAt(40);

    revealIfScrolledPast(element);

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('does nothing without an element', () => {
    expect(() => {
      revealIfScrolledPast(null);
    }).not.toThrow();
  });
});

describe('scrollAgainIfAlreadyThere', () => {
  function clickAt(address: string, path: string, hash?: string, init?: MouseEventInit) {
    window.history.replaceState(null, '', address);
    const { element, scrollIntoView } = elementAt(0);
    element.id = 'cookies';
    document.body.append(element);
    const link = document.createElement('button');
    let isPrevented = false;
    link.addEventListener('click', (event) => {
      scrollAgainIfAlreadyThere(event, path, hash);
      isPrevented = event.defaultPrevented;
    });
    link.dispatchEvent(new MouseEvent('click', { cancelable: true, ...init }));
    element.remove();
    return { isPrevented, scrollIntoView };
  }

  afterEach(() => {
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('goes to the section again when the address already has it', () => {
    const { isPrevented, scrollIntoView } = clickAt('/privacy#cookies', '/privacy', 'cookies');

    expect(isPrevented).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledOnce();
  });

  it('goes to the top when the page is already open', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);

    expect(clickAt('/privacy', '/privacy').isPrevented).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  });

  it.each([
    ['another page', '/terms', {}],
    ['another section', '/privacy#rights', {}],
    ['a new tab', '/privacy#cookies', { ctrlKey: true }],
  ])('leaves %s to the link', (_name, address, init) => {
    const { isPrevented, scrollIntoView } = clickAt(address, '/privacy', 'cookies', init);

    expect(isPrevented).toBe(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
