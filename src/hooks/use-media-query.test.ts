import { act, renderHook } from '@testing-library/react';
import { controllableMatchMedia } from '@/test/mocks/match-media';
import { BELOW_SM_QUERY, useMediaQuery } from './use-media-query';

describe('useMediaQuery', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads whether the query matches and follows its changes', () => {
    const media = controllableMatchMedia(true);
    vi.stubGlobal('matchMedia', media.matchMedia);

    const { result } = renderHook(() => useMediaQuery(BELOW_SM_QUERY));
    expect(result.current).toBe(true);

    act(() => {
      media.change(false);
    });
    expect(result.current).toBe(false);
  });
});
