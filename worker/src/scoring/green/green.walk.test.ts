import { describe, expect, it } from 'vitest';

import type { Sql } from '../../db/sql.ts';
import type { Leg, ValhallaClient } from '../../routing/valhalla.ts';
import type { ParkCandidate } from './green.db.ts';
import { parkWalkTargets, parseGreenParams } from './green.module.ts';
import { addressRoutedWalks } from './green.report.ts';
import { routeParkCandidates } from './green.walk.ts';

const SETTINGS = { first: 5, margin_m: 100, max: 25 };
const RULES = [
  { key: 'small' as const, fullM: 300 },
  { key: 'large' as const, fullM: 1000 },
];

function parks(key: 'small' | 'large', straight: readonly number[]): ParkCandidate[] {
  return straight.map((straight_m, index) => ({
    key,
    poi_id: `${key}-${index + 1}`,
    lng: 26 + index / 1000,
    lat: 44.4,
    straight_m,
  }));
}

/** Walks every park at its straight line times 1.4, except the ones given a fixed walk. */
function walker(fixed: Record<string, number> = {}) {
  const calls: string[][] = [];
  const route = (batch: readonly ParkCandidate[]): Promise<(Leg | null)[]> => {
    calls.push(batch.map((park) => park.poi_id));
    return Promise.resolve(
      batch.map((park) => {
        const meters = fixed[park.poi_id] ?? park.straight_m * 1.4;
        return { meters, seconds: meters / 1.25 };
      }),
    );
  };
  return { calls, route };
}

const GREEN = {
  radii_m: [300, 500, 1000],
  near_radius_m: 500,
  wide_radius_m: 1000,
  share_cap: 0.3,
  small_min_ha: 0.2,
  small_full_m: 300,
  small_zero_m: 1200,
  large_min_ha: 5,
  large_full_m: 1000,
  large_zero_m: 3000,
  canopy_cap: 0.25,
  min_polygon_ha: 0.05,
  walk_detour_factor: 1.3,
  weights: { c1: 35, c2: 15, c3: 25, c4: 15, c5: 10 },
};

describe('routeParkCandidates', () => {
  it('finds the park sixth in a straight line that is first on foot', async () => {
    const candidates = parks('small', [400, 420, 440, 460, 480, 500, 520]);
    const { calls, route } = walker({ 'small-6': 520 });

    const routed = await routeParkCandidates(candidates, RULES, SETTINGS, route);

    expect(calls).toEqual([
      ['small-1', 'small-2', 'small-3', 'small-4', 'small-5'],
      ['small-6', 'small-7'],
    ]);
    const shortest = Math.min(...routed.map((park) => park.leg?.meters ?? Infinity));
    expect(routed.find((park) => park.leg?.meters === shortest)?.poi_id).toBe('small-6');
  });

  it('stops once a walk earns full points, and skips parks a straight line already rules out', async () => {
    const full = walker({ 'small-2': 280 });
    await routeParkCandidates(
      parks('small', [100, 200, 300, 350, 380, 390]),
      RULES,
      SETTINGS,
      full.route,
    );
    expect(full.calls).toHaveLength(1);

    const far = walker();
    await routeParkCandidates(
      parks('small', [300, 310, 320, 330, 340, 900, 950]),
      RULES,
      SETTINGS,
      far.route,
    );
    // the shortest walk is 420 m, so only parks closer than 520 m in a straight line could still win
    expect(far.calls).toHaveLength(1);
  });

  it('routes at most 25 parks of each size', async () => {
    const candidates = parks(
      'large',
      Array.from({ length: 40 }, (_, index) => 1100 + index),
    );
    const { calls, route } = walker(
      Object.fromEntries(candidates.map((park) => [park.poi_id, 2900])),
    );

    const routed = await routeParkCandidates(candidates, RULES, SETTINGS, route);

    expect(routed).toHaveLength(25);
    expect(calls.map((batch) => batch.length)).toEqual([5, 5, 5, 5, 5]);
  });

  it('decides each size on its own threshold, in one call per round', async () => {
    const candidates = [
      ...parks('small', [100, 120, 140, 160, 180, 190]),
      ...parks('large', [800, 900, 1000, 1100, 1150, 1200]),
    ];
    const { calls, route } = walker();

    await routeParkCandidates(candidates, RULES, SETTINGS, route);

    expect(calls).toEqual([
      [
        'small-1',
        'small-2',
        'small-3',
        'small-4',
        'small-5',
        'large-1',
        'large-2',
        'large-3',
        'large-4',
        'large-5',
      ],
      ['large-6'],
    ]);
  });
});

describe('green walk_candidates params', () => {
  it('keep the 5 nearest parks per size when the key is missing (v3/v4)', () => {
    const targets = parkWalkTargets(parseGreenParams(GREEN));
    expect(targets.map((target) => target.maxCandidates)).toEqual([5, 5]);
  });

  it('list up to max parks per size when the key is set (v5)', () => {
    const targets = parkWalkTargets(parseGreenParams({ ...GREEN, walk_candidates: SETTINGS }));
    expect(targets.map((target) => target.maxCandidates)).toEqual([25, 25]);
  });

  it('refuse a max below first', () => {
    expect(() =>
      parseGreenParams({ ...GREEN, walk_candidates: { first: 5, margin_m: 100, max: 3 } }),
    ).toThrow();
  });
});

describe('addressRoutedWalks', () => {
  it('scores the shortest routed walk, reusing the walks of the listed parks', async () => {
    const rows: Record<string, unknown[]> = {
      small: [
        { key: 'small', poi_id: 'near', lng: 26.001, lat: 44.4, straight_m: 200 },
        { key: 'small', poi_id: 'behind-the-rail', lng: 26.002, lat: 44.4, straight_m: 260 },
      ],
      large: [{ key: 'large', poi_id: 'big', lng: 26.03, lat: 44.4, straight_m: 1800 }],
    };
    const sql = ((_strings: TemplateStringsArray, _lng: number, _lat: number, key: string) =>
      Promise.resolve(rows[key] ?? [])) as unknown as Sql;
    const targets: string[] = [];
    const router = {
      matrix: ({ targets: batch }: { targets: { lng: number }[] }) => {
        targets.push(...batch.map((target) => String(target.lng)));
        return Promise.resolve([batch.map(() => ({ meters: 2100, seconds: 1680 }))]);
      },
    } as unknown as ValhallaClient;
    const known = new Map<string, Leg | null>([
      ['near', { meters: 900, seconds: 720 }],
      ['behind-the-rail', { meters: 330, seconds: 264 }],
    ]);

    const walks = await addressRoutedWalks(
      {
        sql,
        router,
        snapshotId: 'snapshot',
        cityId: 'city',
        position: { latitude: 44.4, longitude: 26 },
        params: parseGreenParams({ ...GREEN, walk_candidates: SETTINGS }),
      },
      known,
    );

    expect(walks.small).toEqual({ green_area_id: 'behind-the-rail', walk_m: 330 });
    expect(walks.large).toEqual({ green_area_id: 'big', walk_m: 2100 });
    expect(walks.distanceMethod).toBe('pedestrian_routing');
    expect(targets).toEqual(['26.03']);
  });
});
