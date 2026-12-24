import { act, renderHook } from '@testing-library/react';
import { useNow } from './use-now';

const START = new Date('2026-11-24T08:00:00.000Z');

describe('useNow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('moves on by itself while the page stays open', () => {
    const { result } = renderHook(() => useNow());
    expect(result.current).toEqual(START);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(result.current).toEqual(new Date('2026-11-24T08:01:00.000Z'));
  });

  it('catches up as soon as the page is shown again', () => {
    const { result } = renderHook(() => useNow());
    const later = new Date('2026-11-24T10:00:00.000Z');
    vi.setSystemTime(later);

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(result.current).toEqual(later);
  });
});
