import { describe, expect, it } from 'vitest';
import { reachScaleKey, reachShareDisplay } from './reach-share.ts';

describe('reachShareDisplay', () => {
  it.each([
    [34.4, { under: false, value: 34, fractionDigits: 0 }],
    [10, { under: false, value: 10, fractionDigits: 0 }],
    [9.96, { under: false, value: 10, fractionDigits: 0 }],
    [3.53, { under: false, value: 3.5, fractionDigits: 1 }],
    [4.02, { under: false, value: 4, fractionDigits: 0 }],
    [0.42, { under: false, value: 0.4, fractionDigits: 1 }],
    [0.1, { under: false, value: 0.1, fractionDigits: 1 }],
    [0.04, { under: true, value: 0.1, fractionDigits: 1 }],
    [0, { under: true, value: 1, fractionDigits: 0 }],
  ] as const)('shows %d%% of the city without a zero', (share, display) => {
    expect(reachShareDisplay(share)).toEqual(display);
  });
});

describe('reachScaleKey', () => {
  it.each([
    [80, 'all'],
    [70, 'twoThirds'],
    [50, 'half'],
    [36, 'third'],
    [12, 'tenth'],
    [6, 'around'],
    [0.4, 'around'],
  ] as const)('describes %d%% of the city', (share, scale) => {
    expect(reachScaleKey(share, 4, 170)).toBe(scale);
  });

  it('describes the area around the home when no neighbourhood is reached', () => {
    expect(reachScaleKey(40, 0, 170)).toBe('around');
  });

  it('keeps the share scale when the city has no neighbourhoods on record', () => {
    expect(reachScaleKey(40, 0, 0)).toBe('third');
  });
});
