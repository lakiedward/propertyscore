import { describe, expect, it } from 'vitest';
import { CORESSI_PARKS, buildCoressiResult } from '@/test/factories/smart-check-report';
import {
  cardTitleKind,
  highlights,
  isUpperHalf,
  scoredCategories,
  standing,
  strongestCategories,
  weakPoint,
  type ScoredCategory,
} from './report-summary.utils';
import { parseReportResult } from './report.utils';

function summaryOf(raw: Record<string, unknown>) {
  const result = parseReportResult(raw);
  if (!result) throw new Error('fixture is not a report result');
  const scored = scoredCategories(result);
  return { scored, ...weakPoint(result, scored) };
}

const [titeica, ...otherParks] = CORESSI_PARKS;
if (!titeica) throw new Error('fixture has no nearby park');

describe('weakPoint', () => {
  it('skips green for the next score below 55 when a park is within 300 m', () => {
    const { weak, greenPark, hasNearbyPark, scored } = summaryOf(buildCoressiResult());

    expect(weak?.key).toBe('accessibility');
    expect(greenPark?.name).toBe('Parcul Gheorghe Țițeica');
    expect(hasNearbyPark).toBe(true);
    expect(scored.find((item) => item.key === 'green')?.score).toBe(13);
    expect(strongestCategories(scored, hasNearbyPark).map((item) => item.key)).not.toContain(
      'accessibility',
    );
  });

  it('leaves no weak point when green was the only score below 55', () => {
    const { weak, greenPark } = summaryOf(
      buildCoressiResult({ scores: { safety: 60, accessibility: 60 } }),
    );

    expect(weak).toBeUndefined();
    expect(greenPark?.name).toBe('Parcul Gheorghe Țițeica');
  });

  it('keeps green as the weak point when the nearest park is 301 m away', () => {
    const { weak, greenPark, hasNearbyPark } = summaryOf(
      buildCoressiResult({
        parks: [{ ...titeica, walk_m: 301, walk_seconds: 230 }, ...otherParks],
      }),
    );

    expect(weak?.key).toBe('green');
    expect(greenPark).toBeUndefined();
    expect(hasNearbyPark).toBe(false);
  });

  it('keeps the lower score as the weak point and drops the green sentence', () => {
    const { weak, greenPark } = summaryOf(buildCoressiResult({ scores: { accessibility: 10 } }));

    expect(weak?.key).toBe('accessibility');
    expect(greenPark).toBeUndefined();
  });

  it('keeps the old rule when green has no data', () => {
    const { weak, greenPark, hasNearbyPark } = summaryOf({
      ...buildCoressiResult(),
      green: { status: 'no_data' },
    });

    expect(weak?.key).toBe('green');
    expect(greenPark).toBeUndefined();
    expect(hasNearbyPark).toBe(false);
  });
});

const REPORT_148_VALUES: Record<ScoredCategory['key'], [number, number, number, number]> = {
  air: [99, 99, 27, 5],
  green: [49, 50, 52, 10],
  noise: [77, 68, 61, 12],
  health: [81, 70, 54, 7],
  safety: [65, 72, 50, 15],
  industry: [75, 86, 14, 5],
  education: [92, 82, 48, 8],
  accessibility: [85, 83, 43, 20],
  fifteen_minute: [91, 75, 58, 18],
};

const REPORT_148: ScoredCategory[] = Object.entries(REPORT_148_VALUES).map(
  ([key, [score, average, percentile, weight]]) => ({
    key: key as ScoredCategory['key'],
    score,
    average,
    percentile,
    weight,
    isFlat: false,
    isBuiltArea: true,
  }),
);

function withCategory(key: ScoredCategory['key'], change: Partial<ScoredCategory>) {
  return REPORT_148.map((item) => (item.key === key ? { ...item, ...change } : item));
}

const keys = (items: readonly ScoredCategory[]) => items.map((item) => item.key);

describe('highlights', () => {
  it('picks the cards of report #148 by percentile only', () => {
    const { good, watch } = highlights(REPORT_148);

    expect(keys(good)).toEqual(['noise', 'fifteen_minute', 'health']);
    expect(keys(watch)).toEqual(['industry']);
  });

  it('keeps a top-band score below the 50th percentile out of the watch list', () => {
    const { good, watch } = highlights(REPORT_148);

    expect([...keys(good), ...keys(watch)]).not.toContain('education');
    expect([...keys(good), ...keys(watch)]).not.toContain('air');
    expect([...keys(good), ...keys(watch)]).not.toContain('accessibility');
    expect(keys(highlights(withCategory('education', { score: 84 })).watch)).toEqual([
      'industry',
      'education',
    ]);
  });

  it('leaves out a flat category or one without a percentile', () => {
    expect(keys(highlights(withCategory('noise', { isFlat: true })).good)).not.toContain('noise');
    expect(keys(highlights(withCategory('industry', { percentile: null })).watch)).toEqual([]);
  });

  it('breaks a percentile tie by the higher score, then the higher weight', () => {
    const tied = withCategory('health', { percentile: 61, score: 77, weight: 20 });

    expect(keys(highlights(tied).good).slice(0, 2)).toEqual(['health', 'noise']);
    expect(keys(highlights(withCategory('health', { percentile: 61, score: 70 })).good)[0]).toBe(
      'noise',
    );
  });

  it('shows the lowest percentile first and breaks a tie by the lower score', () => {
    const watch = highlights(
      withCategory('safety', { percentile: 14, score: 60 }).map((item) =>
        item.key === 'green' ? { ...item, percentile: 30 } : item,
      ),
    ).watch;

    expect(keys(watch)).toEqual(['safety', 'industry', 'green']);
  });
});

describe('strongestCategories', () => {
  it('takes the first two good cards of report #148', () => {
    expect(keys(strongestCategories(REPORT_148))).toEqual(['noise', 'fifteen_minute']);
  });

  it('skips the weak point', () => {
    const weakNoise = withCategory('noise', { score: 40 });

    expect(keys(strongestCategories(weakNoise))).toEqual(['fifteen_minute', 'health']);
  });

  it('praises nothing when no category reaches the 50th percentile', () => {
    expect(strongestCategories(REPORT_148.map((item) => ({ ...item, percentile: 20 })))).toEqual(
      [],
    );
  });
});

describe('cardTitleKind', () => {
  it.each([
    [99.6, 'top'],
    [89.5, 'top'],
    [89.4, 'upper'],
    [49.5, 'upper'],
    [49.4, 'lower'],
    [9.5, 'lower'],
    [9.4, 'bottom'],
    [0, 'bottom'],
  ] as const)('uses the shown percentile %d for %s', (percentile, kind) => {
    expect(cardTitleKind(percentile)).toBe(kind);
  });
});

describe('isUpperHalf', () => {
  it.each([
    [99.2, true],
    [50, true],
    [49.4, false],
    [0.5, false],
  ] as const)('marks percentile %d as upper half: %s', (percentile, upper) => {
    const [item] = withCategory('air', { percentile });
    if (!item) throw new Error('report #148 lost its categories');

    expect(isUpperHalf(standing(item))).toBe(upper);
  });
});
