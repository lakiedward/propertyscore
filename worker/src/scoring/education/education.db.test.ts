import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createSql } from '../../db/sql.ts';
import { copyAndCountEducationPois } from './education.db.ts';

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('Education points on snapshot resume', () => {
  it('counts existing education points without counting other categories or cities', async () => {
    const sql = createSql(databaseUrl ?? '');
    const snapshotId = randomUUID();
    const institutionId = randomUUID();
    const period = '2099-12-01';

    try {
      const [cities] = await sql<{ sibiu: string; oradea: string }[]>`
        select
          (select id from public.cities where slug = 'sibiu') as sibiu,
          (select id from public.cities where slug = 'oradea') as oradea
      `;
      if (!cities?.sibiu || !cities.oradea) throw new Error('Missing fixture cities');

      await sql`
        insert into public.score_snapshots (id, scoring_version_id, period, status, finished_at)
        select ${snapshotId}, id, ${period}, 'superseded', now()
        from public.scoring_versions
        where kind = 'online' and is_active
      `;
      await sql`
        insert into private.education_institutions (
          id, city_id, siiir_code, name, levels, location, location_precision, match_status, last_seen_on
        )
        values (
          ${institutionId}, ${cities.sibiu}, ${institutionId}, 'Test school', '{primary,lower_secondary}',
          extensions.st_point(24.15, 45.79, 4326)::extensions.geography, 'manual', 'manual', ${period}
        )
      `;
      await sql`
        insert into private.poi_features (snapshot_id, city_id, source_ref, category, location)
        values (
          ${snapshotId}, ${cities.oradea}, 'test:cafe', 'cafe',
          extensions.st_point(21.94, 47.05, 4326)::extensions.geography
        )
      `;

      expect(await copyAndCountEducationPois(sql, snapshotId, cities.sibiu, period)).toBe(1);
      expect(await copyAndCountEducationPois(sql, snapshotId, cities.sibiu, period)).toBe(1);
      expect(await copyAndCountEducationPois(sql, snapshotId, cities.oradea, period)).toBe(0);
    } finally {
      try {
        await sql`delete from public.score_snapshots where id = ${snapshotId}`;
        await sql`delete from private.education_institutions where id = ${institutionId}`;
      } finally {
        await sql.end();
      }
    }
  });
});
