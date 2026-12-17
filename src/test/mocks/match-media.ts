type MediaAnswer = boolean | ((query: string) => boolean);

function toMatcher(answer: MediaAnswer) {
  return typeof answer === 'function' ? answer : () => answer;
}

function controllableMatchMedia(initial: MediaAnswer) {
  let matcher = toMatcher(initial);
  const listeners = new Set<EventListener>();
  const matchMedia = (query: string): MediaQueryList => ({
    get matches() {
      return matcher(query);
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
  const change = (next: MediaAnswer) => {
    matcher = toMatcher(next);
    listeners.forEach((listener) => {
      listener(new Event('change'));
    });
  };
  return { matchMedia, change };
}

export function stubMatchMedia(initial: MediaAnswer) {
  const media = controllableMatchMedia(initial);
  vi.stubGlobal('matchMedia', media.matchMedia);
  onTestFinished(() => {
    vi.stubGlobal('matchMedia', controllableMatchMedia(false).matchMedia);
  });
  return media;
}

export function matchesQueries(...queries: string[]) {
  return (query: string) => queries.includes(query);
}
