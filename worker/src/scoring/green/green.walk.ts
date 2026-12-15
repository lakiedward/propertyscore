import type { Leg } from '../../routing/valhalla.ts';
import type { ParkCandidate, ParkSize } from './green.db.ts';

export type WalkCandidatesParams = { first: number; margin_m: number; max: number };

export type SizeRule = { key: ParkSize; fullM: number };

export type RoutedPark<T extends ParkCandidate> = T & { leg: Leg | null };

function shortestWalk<T extends ParkCandidate>(routed: readonly RoutedPark<T>[]): number | null {
  let shortest: number | null = null;
  for (const park of routed) {
    if (park.leg && (shortest === null || park.leg.meters < shortest)) shortest = park.leg.meters;
  }
  return shortest;
}

/**
 * Routes the parks of each size in straight-line order, in batches: first `first` of them, then, while
 * the shortest walk found is still past the full-points distance, the next ones that sit closer in a
 * straight line than that walk plus `margin_m` (a park farther than that cannot win), up to `max`.
 * Without a walk yet, every next park could still win. Candidates must come sorted by straight_m per size.
 */
export async function routeParkCandidates<T extends ParkCandidate>(
  candidates: readonly T[],
  rules: readonly SizeRule[],
  settings: WalkCandidatesParams,
  route: (batch: readonly T[]) => Promise<readonly (Leg | null)[]>,
): Promise<RoutedPark<T>[]> {
  const queues = new Map(
    rules.map((rule) => [
      rule.key,
      {
        rule,
        waiting: candidates.filter((park) => park.key === rule.key).slice(0, settings.max),
        routed: [] as RoutedPark<T>[],
      },
    ]),
  );
  let batch = [...queues.values()].flatMap((queue) => queue.waiting.splice(0, settings.first));
  while (batch.length > 0) {
    const legs = await route(batch);
    batch.forEach((park, index) => {
      queues.get(park.key)?.routed.push({ ...park, leg: legs[index] ?? null });
    });
    batch = [];
    for (const queue of queues.values()) {
      const shortest = shortestWalk(queue.routed);
      if (shortest !== null && shortest <= queue.rule.fullM) continue;
      const reach = shortest === null ? Infinity : shortest + settings.margin_m;
      let next = 0;
      while (
        next < Math.min(settings.first, queue.waiting.length) &&
        (queue.waiting[next]?.straight_m ?? Infinity) < reach
      ) {
        next += 1;
      }
      batch.push(...queue.waiting.splice(0, next));
    }
  }
  return [...queues.values()].flatMap((queue) => queue.routed);
}
