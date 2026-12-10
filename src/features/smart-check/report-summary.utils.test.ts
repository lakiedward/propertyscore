import { describe, expect, it } from 'vitest';
import { CORESSI_PARKS, buildCoressiResult } from '@/test/factories/smart-check-report';
import { scoredCategories, strongestCategories, weakPoint } from './report-summary.utils';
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
