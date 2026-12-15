import { z } from 'zod';

import type { Sql, SqlQueries } from '../db/sql.ts';
import type { CategoryKey, ContextKey } from '../scoring/categories.ts';

export type CellCategory = {
  score: number | null;
  inputs: unknown;
  cityId: string;
};

export async function readCellIsResidential(
  sql: SqlQueries,
  snapshotId: string,
  cellId: string,
): Promise<boolean> {
  const [row] = await sql<{ is_residential: boolean }[]>`
    select coalesce(is_residential, false) as is_residential
    from private.cell_scores
    where snapshot_id = ${snapshotId} and cell_id = ${cellId}
  `;
  return row?.is_residential ?? false;
}

export async function readCellCategory(
  sql: SqlQueries,
  snapshotId: string,
  cellId: string,
  key: CategoryKey,
): Promise<CellCategory | undefined> {
  const [row] = await sql<{ score: number | null; inputs: unknown; city_id: string }[]>`
    select
      (cs.categories ->> ${key})::int as score,
      cs.inputs -> ${key} as inputs,
      g.city_id
    from private.cell_scores cs
    join private.grid_cells g on g.id = cs.cell_id
    where cs.snapshot_id = ${snapshotId} and cs.cell_id = ${cellId}
  `;
  if (!row) return undefined;
  return { score: row.score, inputs: row.inputs, cityId: row.city_id };
}

export async function readNeighbourInputs(
  sql: Sql,
  snapshotId: string,
  cellId: string,
  key: CategoryKey,
): Promise<unknown[]> {
  const rows = await sql<{ inputs: unknown }[]>`
    select inputs -> ${key} as inputs
    from private.report_cell_neighbours(${snapshotId}, ${cellId})
  `;
  return rows.map((row) => row.inputs);
}

export function sectionParams(params: unknown, key: CategoryKey | ContextKey): unknown {
  const parsed = z.record(z.string(), z.unknown()).safeParse(params);
  return parsed.success ? parsed.data[key] : undefined;
}
