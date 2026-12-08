import type { Logger } from '../lib/logger.ts';
import type { Leg } from '../routing/valhalla.ts';
import type { Candidate } from '../routing/walk-access.ts';

type RoutedMethod = 'pedestrian_routing' | 'car_routing';

export async function reportRoutesByKey<T extends Candidate>(
  candidates: readonly T[],
  route: (() => Promise<(Leg | null)[]>) | null,
  estimate: (candidate: T) => Leg,
  method: RoutedMethod,
  logger: Logger,
) {
  const legs =
    candidates.length === 0 || !route
      ? []
      : await route().catch((error: unknown) => {
          logger.warn('Report routes unavailable; estimating travel times', {
            distance_method: method,
            error: error instanceof Error ? error.message : String(error),
          });
          return [];
        });
  const groups = new Map<string, { candidate: T; leg: Leg | null }[]>();
  candidates.forEach((candidate, index) => {
    const group = groups.get(candidate.key) ?? [];
    group.push({ candidate, leg: legs[index] ?? null });
    groups.set(candidate.key, group);
  });

  return new Map(
    [...groups].map(([key, group]) => {
      const routed = group.flatMap(({ candidate, leg }) => (leg ? [{ candidate, leg }] : []));
      const routes = routed.length
        ? routed
        : group.map(({ candidate }) => ({ candidate, leg: estimate(candidate) }));
      routes.sort((a, b) => a.leg.seconds - b.leg.seconds);
      return [key, { routes, method: routed.length ? method : ('straight_line' as const) }];
    }),
  );
}
