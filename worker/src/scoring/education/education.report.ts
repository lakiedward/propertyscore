import { z } from 'zod';

import type { JsonObject, SqlQueries } from '../../db/sql.ts';
import { readCellCategory, sectionParams } from '../../report/cell-category.ts';
import { reportRoutesByKey } from '../../report/report-routes.ts';
import type { ReportSection } from '../../report/report-section.ts';
import type { LngLat } from '../../routing/valhalla.ts';
import { candidateSchema, legsFromOrigin, straightLineLeg } from '../../routing/walk-access.ts';
import { nearestTwo } from './education.formula.ts';
import {
  educationParamsSchema,
  SCORED_LEVEL_CATEGORY,
  SCORED_LEVELS,
  type EducationParams,
} from './education.params.ts';

const levelInputSchema = z.object({
  t1: z.number().nullable(),
  t2: z.number().nullable(),
  s: z.number(),
});

const inputsSchema = z.object({
  levels: z.object({
    kindergarten: levelInputSchema,
    school: levelInputSchema,
    high_school: levelInputSchema,
  }),
  counts: z.record(z.string(), z.number()),
  nearest_ids: z.array(z.string()),
  distance_method: z.string(),
});

const institutionSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  levels: z.array(z.string()),
  ownership: z.string(),
  longitude: z.number(),
  latitude: z.number(),
  distance_m: z.number(),
});

const educationCandidateSchema = candidateSchema.extend({
  institution_id: z.string(),
  entity: z.string(),
});

async function readCandidates(
  sql: SqlQueries,
  snapshotId: string,
  cellId: string,
  origin: LngLat,
  params: EducationParams,
) {
  const metersPerMinute = (params.walk_speed_kmh * 1000) / 60;
  const targets = SCORED_LEVELS.map((key) => ({
    key,
    category: SCORED_LEVEL_CATEGORY[key],
    radius_m: params.levels[key].zero_min * metersPerMinute,
  }));
  const rows = await sql`
    select target.key, p.id as poi_id,
      (p.tags ->> 'institution_id')::uuid as institution_id,
      p.tags ->> 'entity' as entity,
      extensions.st_x(p.location::extensions.geometry) as lng,
      extensions.st_y(p.location::extensions.geometry) as lat,
      extensions.st_distance(
        p.location,
        extensions.st_point(${origin.lng}, ${origin.lat}, 4326)::extensions.geography
      ) as straight_m
    from private.cell_scores cs
    join private.grid_cells g on g.id = cs.cell_id
    cross join jsonb_to_recordset(${sql.json(targets)}::jsonb) target(key text, category text, radius_m float8)
    cross join lateral (
      select p.id, p.location, p.tags, extensions.st_distance(p.location, g.center) as distance_m
      from private.poi_features p
      where p.snapshot_id = cs.snapshot_id and p.city_id = g.city_id
        and p.category = target.category
        and extensions.st_dwithin(p.location, g.center, target.radius_m)
      order by distance_m, p.id
      limit ${params.max_candidates}
    ) p
    where cs.snapshot_id = ${snapshotId} and cs.cell_id = ${cellId}
    order by target.key, p.distance_m, p.id
  `;
  return z.array(educationCandidateSchema).parse(rows);
}

async function snapshotHasEducationPois(sql: SqlQueries, snapshotId: string, cityId: string) {
  const [row] = await sql<{ found: boolean }[]>`
    select exists (
      select from private.poi_features
      where snapshot_id = ${snapshotId} and city_id = ${cityId}
        and category = any(${Object.values(SCORED_LEVEL_CATEGORY)}::text[])
    ) as found
  `;
  return row?.found === true;
}

function roundedMinutes(minutes: number | undefined) {
  return minutes === undefined ? null : Math.round(minutes * 10) / 10;
}

async function readInstitutions(
  sql: SqlQueries,
  snapshotId: string,
  ids: readonly string[],
  position: { longitude: number; latitude: number },
  source: 'register' | 'legacyCopy' | 'snapshot',
): Promise<z.infer<typeof institutionSchema>[]> {
  if (ids.length === 0) return [];
  const institutions =
    source === 'snapshot'
      ? sql`
          select distinct on (p.tags->>'institution_id')
            p.tags->>'institution_id' as id, p.name,
            array(select jsonb_array_elements_text(p.tags->'levels')) as levels,
            p.tags->>'ownership' as ownership, p.location
          from private.poi_features p
          where p.snapshot_id = ${snapshotId} and p.tags ? 'institution_id'
            and p.tags->>'institution_id' = any(${ids}::text[])
          order by p.tags->>'institution_id', p.category
        `
      : source === 'legacyCopy'
        ? sql`
            select i.institution_id::text as id, i.name, i.levels, i.ownership, i.location
            from private.legacy_report_institutions i
            where i.snapshot_id = ${snapshotId} and i.institution_id = any(${ids}::uuid[])
          `
        : sql`
            select i.id::text as id, i.name, i.levels::text[] as levels, i.ownership, i.location
            from private.education_institutions i
            where i.id = any(${ids}::uuid[]) and i.location is not null
          `;
  const rows = await sql`
    select
      i.id,
      i.name,
      i.levels,
      i.ownership,
      extensions.st_x(i.location::extensions.geometry) as longitude,
      extensions.st_y(i.location::extensions.geometry) as latitude,
      extensions.st_distance(
        i.location,
        extensions.st_point(${position.longitude}, ${position.latitude}, 4326)::extensions.geography
      )::float8 as distance_m
    from (${institutions}) i
    order by distance_m, id
  `;
  return z.array(institutionSchema).parse(rows);
}

export const educationReportSection: ReportSection = {
  key: 'education',
  build: async ({
    sql: pool,
    registrySql,
    snapshotId,
    cellId,
    latitude,
    longitude,
    params,
    router,
    logger,
  }) => {
    const sql = registrySql ?? pool;
    const educationParams = educationParamsSchema.parse(sectionParams(params, 'education'));
    const cell = await readCellCategory(sql, snapshotId, cellId, 'education');
    if (!cell) return null;
    const inputs = inputsSchema.safeParse(cell.inputs);
    if (cell.score === null || !inputs.success) {
      return { schema_version: 2, status: 'no_data' };
    }
    const [source] = await sql<{ legacy_observed_at: Date | null }[]>`
      select legacy_observed_at from private.industry_snapshot_source where snapshot_id=${snapshotId}
    `;
    const observedAt = source?.legacy_observed_at?.toISOString();
    const origin = { lat: latitude, lng: longitude };
    const candidates = await readCandidates(sql, snapshotId, cellId, origin, educationParams);
    const fromAddress =
      candidates.length > 0 || (await snapshotHasEducationPois(sql, snapshotId, cell.cityId));
    const { walk_speed_kmh, walk_detour_factor } = educationParams;
    const byLevel = await reportRoutesByKey(
      candidates,
      router
        ? () => legsFromOrigin(router, origin, candidates, walk_speed_kmh, walk_detour_factor)
        : null,
      ({ straight_m }) => straightLineLeg(straight_m, walk_speed_kmh, walk_detour_factor),
      'pedestrian_routing',
      logger,
    );
    const walkingDistances = new Map<string, number>();
    const levels = SCORED_LEVELS.map((level) => {
      const routes = byLevel.get(level);
      const { first, second } = nearestTwo(
        (routes?.routes ?? []).map(({ candidate, leg }) => ({
          institutionId: candidate.institution_id,
          entity: candidate.entity,
          minutes: leg.seconds / 60,
        })),
      );
      const nearest = routes?.routes.find(
        ({ candidate }) => candidate.institution_id === first?.institutionId,
      );
      if (nearest && first) walkingDistances.set(first.institutionId, nearest.leg.meters);
      return {
        key: level,
        nearest_min: fromAddress ? roundedMinutes(first?.minutes) : inputs.data.levels[level].t1,
        second_min: fromAddress ? roundedMinutes(second?.minutes) : inputs.data.levels[level].t2,
        distance_method: routes?.method ?? null,
        points: inputs.data.levels[level].s,
        weight: educationParams.levels[level].weight,
        full_min: educationParams.levels[level].full_min,
        zero_min: educationParams.levels[level].zero_min,
      };
    });
    const institutions = await readInstitutions(
      sql,
      snapshotId,
      fromAddress ? [...walkingDistances.keys()] : inputs.data.nearest_ids,
      {
        longitude,
        latitude,
      },
      fromAddress || (source && !observedAt) ? 'snapshot' : observedAt ? 'legacyCopy' : 'register',
    );
    const section: JsonObject = {
      schema_version: 2,
      status: 'scored',
      distance_origin: fromAddress ? 'address' : 'cell_center',
      ...(observedAt ? { legacy_observed_at: observedAt } : {}),
      levels,
      counts: inputs.data.counts,
      institutions: institutions.map((institution) => ({
        id: institution.id,
        name: institution.name,
        levels: institution.levels,
        ownership: institution.ownership,
        location: [
          Number(institution.longitude.toFixed(6)),
          Number(institution.latitude.toFixed(6)),
        ],
        walk_m:
          walkingDistances.get(institution.id) ??
          Math.round(institution.distance_m * walk_detour_factor),
      })),
    };
    return section;
  },
};
