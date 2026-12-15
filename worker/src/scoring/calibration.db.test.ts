import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSql, type Sql } from '../db/sql.ts';
import { calibrateCellScores, parseCalibration } from './calibration.ts';

const databaseUrl = process.env.DATABASE_URL;

const V3 = parseCalibration({
  calibration: {
    safety: { neutral: 50, full_at: 63 },
    accessibility: { full_at: 63 },
    green: { full_at: 77 },
  },
});

describe.skipIf(!databaseUrl)('calibrateCellScores against the local database', () => {
  let sql: Sql;
  let snapshotId = '';
  let cityId = '';
  let hadCells = false;
  let cells: string[] = [];

  beforeAll(async () => {
    sql = createSql(databaseUrl ?? '');
    const [city] = await sql<{ id: string }[]>`select id from public.cities where slug = 'sibiu'`;
    cityId = city?.id ?? '';
    const [existing] = await sql<{ has_cells: boolean }[]>`
      select exists (select 1 from private.grid_cells where city_id = ${cityId}) as has_cells
    `;
    hadCells = existing?.has_cells ?? false;
    await sql`select private.build_grid_cells(${cityId}, 175)`;
    const [started] = await sql<{ id: string }[]>`
      select private.start_score_snapshot('2026-11-01') as id
    `;
    snapshotId = started?.id ?? '';
    await sql`select private.seed_cell_scores(${snapshotId}, ${cityId})`;
    const rows = await sql<{ cell_id: string }[]>`
      select cell_id from private.cell_scores where snapshot_id = ${snapshotId}
      order by cell_id limit 2
    `;
    cells = rows.map(({ cell_id }) => cell_id);
    await sql`
      update private.cell_scores
      set categories = '{"safety": 60, "accessibility": 72, "green": 40, "education": 70}'::jsonb
      where snapshot_id = ${snapshotId} and cell_id = ${cells[0] ?? ''}
    `;
    await sql`
      update private.cell_scores
      set categories = '{"safety": 44, "noise": 55}'::jsonb
      where snapshot_id = ${snapshotId} and cell_id = ${cells[1] ?? ''}
    `;
  });

  afterAll(async () => {
    if (snapshotId) await sql`delete from public.score_snapshots where id = ${snapshotId}`;
    if (!hadCells) await sql`delete from private.grid_cells where city_id = ${cityId}`;
    await sql.end({ timeout: 5 });
  });

  async function read(cellId: string) {
    const [row] = await sql<{ categories: Record<string, number>; raw: unknown }[]>`
      select categories, inputs -> 'calibration' as raw from private.cell_scores
      where snapshot_id = ${snapshotId} and cell_id = ${cellId}
    `;
    return row;
  }

  it('stretches the listed categories once, keeps the raw scores and the other categories', async () => {
    if (!V3) throw new Error('The test calibration does not parse');
    for (let run = 0; run < 2; run += 1) {
      await calibrateCellScores(sql, snapshotId, V3);
      expect(await read(cells[0] ?? '')).toEqual({
        categories: { safety: 88, accessibility: 100, green: 52, education: 70 },
        raw: { safety: 60, accessibility: 72, green: 40 },
      });
      expect(await read(cells[1] ?? '')).toEqual({
        categories: { safety: 44, noise: 55 },
        raw: { safety: 44 },
      });
    }
  });
});
