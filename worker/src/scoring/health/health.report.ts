import { z } from 'zod';

import type { JsonObject, Sql } from '../../db/sql.ts';
import { readCellCategory, sectionParams } from '../../report/cell-category.ts';
import { reportRoutesByKey } from '../../report/report-routes.ts';
import type { ReportSection } from '../../report/report-section.ts';
import type { LngLat } from '../../routing/valhalla.ts';
import { candidateSchema, legsFromOrigin, straightLineLeg } from '../../routing/walk-access.ts';
import { carLegs, straightLineCarLeg } from './health.access.ts';
import { healthParamsSchema, type HealthParams } from './health.params.ts';
import { EMERGENCY_CATEGORY, NIGHT_PHARMACY_CATEGORY } from './health.sources.ts';

const LAYER_CATEGORIES = {
  h1: 'health_pharmacy',
  h2: 'health_primary',
  h3: 'health_clinic',
  h4: EMERGENCY_CATEGORY,
  h5: NIGHT_PHARMACY_CATEGORY,
} as const;
const HEALTH_LAYERS = Object.keys(LAYER_CATEGORIES) as (keyof typeof LAYER_CATEGORIES)[];

const layerSchema = z.object({
  value: z.number(),
  n: z.number().nullable(),
  mode: z.enum(['walk', 'car']).nullable(),
});

const inputsSchema = z.object({
  missing: z.array(z.string()),
  h1: layerSchema.optional(),
  h2: layerSchema.optional(),
  h3: layerSchema.optional(),
  h4: layerSchema.optional(),
  h5: layerSchema.optional(),
});

const placeCandidateSchema = candidateSchema.extend({
  name: z.string().nullable(),
  mode: z.enum(['walk', 'car']),
});

async function readCandidates(
  sql: Sql,
  snapshotId: string,
  cellId: string,
  origin: LngLat,
  inputs: z.infer<typeof inputsSchema>,
  params: HealthParams,
) {
  const targets = HEALTH_LAYERS.flatMap((key) => {
    const mode = inputs[key]?.mode;
    if (!mode) return [];
    return [
      {
        key,
        mode,
        poi_categories: [LAYER_CATEGORIES[key]],
        search_radius_m: mode === 'car' ? params.car_search_radius_m : params.search_radius_m,
        max_candidates: mode === 'car' ? params.car_max_candidates : params.max_candidates,
      },
    ];
  });
  if (!targets.length) return [];

  // Select the snapshot shortlist at the cell centre before measuring from the address.
  const rows = await sql`
    select
      p.key, target.mode, p.poi_id, p.name, p.lng, p.lat,
      extensions.st_distance(
        extensions.st_point(p.lng, p.lat, 4326)::extensions.geography,
        extensions.st_point(${origin.lng}, ${origin.lat}, 4326)::extensions.geography
      ) as straight_m
    from private.grid_cells g
    cross join lateral private.walk_candidates_from(${snapshotId}, g.center, ${sql.json(targets)}::jsonb) p
    join jsonb_to_recordset(${sql.json(targets)}::jsonb) target(key text, mode text) on target.key = p.key
    where g.id = ${cellId}
    order by p.key, p.straight_m, p.poi_id
  `;
  return z.array(placeCandidateSchema).parse(rows);
}

export const healthReportSection: ReportSection = {
  key: 'health',
  build: async ({ sql, snapshotId, cellId, latitude, longitude, params, router, logger }) => {
    const healthParams = healthParamsSchema.parse(sectionParams(params, 'health'));
    const cell = await readCellCategory(sql, snapshotId, cellId, 'health');
    if (!cell) return null;
    const inputs = inputsSchema.safeParse(cell.inputs);
    if (cell.score === null || !inputs.success) {
      return { schema_version: 2, status: 'no_data' };
    }
    const origin = { lat: latitude, lng: longitude };
    const candidates = await readCandidates(
      sql,
      snapshotId,
      cellId,
      origin,
      inputs.data,
      healthParams,
    );
    const walk = candidates.filter(({ mode }) => mode === 'walk');
    const car = candidates.filter(({ mode }) => mode === 'car');
    const { walk_speed_kmh, walk_detour_factor, car_speed_kmh, car_detour_factor } = healthParams;
    const [walkingRoutes, drivingRoutes] = await Promise.all([
      reportRoutesByKey(
        walk,
        router
          ? () => legsFromOrigin(router, origin, walk, walk_speed_kmh, walk_detour_factor)
          : null,
        ({ straight_m }) => straightLineLeg(straight_m, walk_speed_kmh, walk_detour_factor),
        'pedestrian_routing',
        logger,
      ),
      reportRoutesByKey(
        car,
        router ? () => carLegs(router, origin, car, car_speed_kmh, car_detour_factor) : null,
        ({ straight_m }) => straightLineCarLeg(straight_m, car_speed_kmh, car_detour_factor),
        'car_routing',
        logger,
      ),
    ]);
    const section: JsonObject = {
      schema_version: 2,
      status: 'scored',
      missing: inputs.data.missing,
      layers: HEALTH_LAYERS.map((key) => {
        const layer = inputs.data[key];
        const routes = (layer?.mode === 'car' ? drivingRoutes : walkingRoutes).get(key);
        const nearest = routes?.routes[0];
        const place = nearest?.candidate;
        return {
          key,
          points: layer?.value ?? null,
          minutes: nearest ? Math.round(nearest.leg.seconds / 6) / 10 : null,
          distance_method: routes?.method ?? null,
          count: layer?.n ?? null,
          mode: layer?.mode ?? null,
          weight: healthParams.layers[key].weight,
          place: place
            ? {
                id: place.poi_id,
                name: place.name,
                location: [Number(place.lng.toFixed(6)), Number(place.lat.toFixed(6))],
              }
            : null,
        };
      }),
    };
    return section;
  },
};
