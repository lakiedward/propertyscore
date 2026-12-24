import '@testing-library/jest-dom/vitest';
import { changeLocale, i18n } from '@/i18n/i18n';
import enHome from '@/i18n/locales/en/home.json';
import enListings from '@/i18n/locales/en/listings.json';
import enPublish from '@/i18n/locales/en/publish.json';
import enSmartCheck from '@/i18n/locales/en/smartCheck.json';
import roHome from '@/i18n/locales/ro/home.json';
import roListings from '@/i18n/locales/ro/listings.json';
import roPublish from '@/i18n/locales/ro/publish.json';
import roSmartCheck from '@/i18n/locales/ro/smartCheck.json';
import { server } from './msw/server';

const FEATURE_BUNDLES = {
  ro: { home: roHome, listings: roListings, publish: roPublish, smartCheck: roSmartCheck },
  en: { home: enHome, listings: enListings, publish: enPublish, smartCheck: enSmartCheck },
};

for (const [language, bundles] of Object.entries(FEATURE_BUNDLES)) {
  for (const [namespace, bundle] of Object.entries(bundles)) {
    i18n.addResourceBundle(language, namespace, bundle);
  }
}

function matchMediaStub(query: string): MediaQueryList {
  return {
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  };
}

class ResizeObserverStub {
  observe() {
    return undefined;
  }
  unobserve() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal('matchMedia', matchMediaStub);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.setPointerCapture = vi.fn();
  window.scrollTo = vi.fn();
  server.listen({ onUnhandledRequest: 'error' });
});

beforeEach(async () => {
  await changeLocale('ro');
});

afterEach(() => {
  server.resetHandlers();
  localStorage.clear();
});

afterAll(() => {
  server.close();
});
