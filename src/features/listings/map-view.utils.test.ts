import { readRememberedMapView, rememberMapView } from './map-view.utils';

describe('map view memory', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('carries on when the browser refuses to store or read the position', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });

    expect(() => {
      rememberMapView('timisoara', [21.23, 45.75], 13);
    }).not.toThrow();
    expect(readRememberedMapView('timisoara', 1)).toBeUndefined();
  });

  it('gives back the last map position for the same city filter with a new request id', () => {
    rememberMapView('timisoara', [21.23, 45.75], 13);

    expect(readRememberedMapView('timisoara', 4)).toEqual({
      position: [21.23, 45.75],
      zoom: 13,
      requestId: 4,
    });
  });

  it('ignores a position saved under another city filter', () => {
    rememberMapView('timisoara', [21.23, 45.75], 13);
    expect(readRememberedMapView(undefined, 1)).toBeUndefined();

    rememberMapView(undefined, [21.23, 45.75], 13);
    expect(readRememberedMapView('cluj-napoca', 1)).toBeUndefined();
    expect(readRememberedMapView(undefined, 1)).toEqual({
      position: [21.23, 45.75],
      zoom: 13,
      requestId: 1,
    });
  });

  it('ignores a stored value it cannot read', () => {
    sessionStorage.setItem('ps-listings-map-view', '{"zoom":"far"}');

    expect(readRememberedMapView(undefined, 1)).toBeUndefined();
  });
});
