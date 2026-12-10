import { act, renderHook } from '@testing-library/react';
import { stubMatchMedia } from '@/test/mocks/match-media';
import { BELOW_SM_QUERY, useMediaQuery } from './use-media-query';

describe('useMediaQuery', () => {
  it('reads whether the query matches and follows its changes', () => {
    const media = stubMatchMedia(true);

    const { result } = renderHook(() => useMediaQuery(BELOW_SM_QUERY));
    expect(result.current).toBe(true);

    act(() => {
      media.change(false);
    });
    expect(result.current).toBe(false);
  });
});
