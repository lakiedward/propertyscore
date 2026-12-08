export function controllableMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<EventListener>();
  const matchMedia = (query: string): MediaQueryList => ({
    get matches() {
      return matches;
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === 'function') {
        listeners.add(listener);
      }
    },
    removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === 'function') {
        listeners.delete(listener);
      }
    },
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  });
  const change = (next: boolean) => {
    matches = next;
    listeners.forEach((listener) => {
      listener(new Event('change'));
    });
  };
  return { matchMedia, change };
}
