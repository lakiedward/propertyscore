import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSql, type Sql } from '../db/sql.ts';
import { WorkerError } from '../lib/errors.ts';
import { createLogger } from '../lib/logger.ts';
import { fifteenMinuteReportSection } from '../scoring/fifteen-minute/fifteen-minute.report.ts';
import { interpolateAddressCategories } from './address-scores.ts';
import { generateReport } from './generate-report.ts';
import { insertReport } from './report.db.ts';
import type { ReportSection } from './report-section.ts';
import { REPORT_SECTIONS } from './sections.ts';

const silentLogger = createLogger('error', () => undefined);

const databaseUrl = process.env.DATABASE_URL;

const OWNER_ID = 'e0000000-0000-4000-8000-0000000000aa';
const OWNER_EMAIL = 'report-owner@example.test';
const PIATA_MARE = { latitude: 45.7983, longitude: 24.152 };

const greenSection: ReportSection = {
  key: 'green',
  build: ({ citySlug, latitude }) =>
    Promise.resolve({ status: 'scored', city: citySlug, latitude }),
};

const noiseSection: ReportSection = {
  key: 'noise',
  build: () => Promise.resolve({ status: 'scored' }),
};

const brokenSection: ReportSection = {
  key: 'noise',
  build: () => Promise.reject(new WorkerError('noise_map_missing', 'No noise map')),
};

describe.skipIf(!databaseUrl)('generateReport against the local database', () => {
  let sql: Sql;
  let previousReady: string | undefined;
  let hadSibiuCells = false;
  let snapshotId = '';

  beforeAll(async () => {
    sql = createSql(databaseUrl ?? '');
    const [ready] = await sql<{ id: string }[]>`
      select id from public.score_snapshots where status = 'ready'
    `;
    previousReady = ready?.id;
    const [cells] = await sql<{ has_cells: boolean }[]>`
      select exists (
        select 1 from private.grid_cells g
        join public.cities c on c.id = g.city_id
        where c.slug = 'sibiu' and g.size_m = 175
      ) as has_cells
    `;
    hadSibiuCells = cells?.has_cells ?? false;

    await sql`insert into auth.users (id, email) values (${OWNER_ID}, ${OWNER_EMAIL})`;
    const [started] = await sql<{ id: string }[]>`
      select private.start_score_snapshot('2026-11-01') as id
    `;
    snapshotId = started?.id ?? '';
    await sql`
      select private.build_grid_cells(c.id, 175), private.seed_cell_scores(${snapshotId}, c.id)
      from public.cities c where c.slug = 'sibiu'
    `;
    await sql`
      update private.cell_scores set categories = '{"green": 70, "noise": 50}'
      where snapshot_id = ${snapshotId}
    `;
    await sql`select private.compute_overall_scores(${snapshotId})`;
    await sql`select private.compute_snapshot_stats(${snapshotId})`;
    await sql`
      update public.score_snapshots
      set status = 'superseded'
      where status = 'ready'
    `;
    await sql`
      update public.score_snapshots
      set status = 'ready', finished_at = now(), source_dates = '{"osm": "2026-10-31"}'
      where id = ${snapshotId}
    `;
  });

  afterAll(async () => {
    await sql`delete from public.online_reports where owner_id = ${OWNER_ID}`;
    await sql`delete from auth.users where id = ${OWNER_ID}`;
    await sql`delete from public.score_snapshots where id = ${snapshotId}`;
    if (!hadSibiuCells) {
      await sql`
        delete from private.grid_cells
        where city_id = (select id from public.cities where slug = 'sibiu')
      `;
    }
    if (previousReady) {
      await sql`update public.score_snapshots set status = 'ready' where id = ${previousReady}`;
    }
    await sql.end({ timeout: 5 });
  });

  it('freezes the zone summary and the score sections into a ready report', async () => {
    const reportId = await insertReport(sql, {
      ownerEmail: OWNER_EMAIL.toUpperCase(),
      ...PIATA_MARE,
      addressText: 'Piața Mare 1, Sibiu',
      locale: 'en',
    });
    await generateReport({
      sql,
      reportId,
      sections: [greenSection, noiseSection],
      logger: silentLogger,
    });

    const [report] = await sql<
      {
        status: string;
        overall_score: number;
        locale: string;
        snapshot_id: string;
        result: Record<string, unknown>;
      }[]
    >`
      select status, overall_score, locale, snapshot_id, result
      from public.online_reports where id = ${reportId}
    `;
    expect(report).toMatchObject({
      status: 'ready',
      overall_score: 59,
      locale: 'en',
      snapshot_id: snapshotId,
    });
    expect(report?.result).toMatchObject({
      schema_version: 1,
      city: { slug: 'sibiu', name: 'Sibiu' },
      zone: { score: 59, percentile: 50, city_avg: 59 },
      categories: { green: { score: 70, city_avg: 70, weight: 10 }, safety: { score: null } },
      green: { city: 'sibiu', latitude: PIATA_MARE.latitude },
    });
  });

  it('excludes interpolated scores without a scored chapter and hides chapters without a score', async () => {
    const [cell] = await sql<{ id: string }[]>`
      select private.find_grid_cell(
        extensions.st_point(${PIATA_MARE.longitude}, ${PIATA_MARE.latitude}, 4326)::extensions.geography,
        175
      ) as id
    `;
    if (!cell) throw new Error('Missing report cell');
    await sql`
      update private.cell_scores
      set categories = categories || case when cell_id = ${cell.id}
        then '{"accessibility":95}'::jsonb
        else '{"accessibility":95,"fifteen_minute":80}'::jsonb
      end
      where snapshot_id = ${snapshotId}
    `;
    try {
      const location = { latitude: PIATA_MARE.latitude + 0.0001, longitude: PIATA_MARE.longitude };
      const scores = await interpolateAddressCategories(sql, {
        ...location,
        snapshotId,
        cellId: cell.id,
      });
      expect(scores).toMatchObject({ accessibility: 95, fifteen_minute: 80 });
      const reportId = await insertReport(sql, {
        ownerEmail: OWNER_EMAIL,
        ...location,
        addressText: 'Piața Mare, Sibiu',
        locale: 'ro',
      });
      await generateReport({
        sql,
        reportId,
        sections: [
          greenSection,
          fifteenMinuteReportSection,
          {
            key: 'accessibility',
            build: () =>
              Promise.resolve({ schema_version: 1, status: 'car_only', destinations: [] }),
          },
          {
            key: 'air',
            build: () => Promise.resolve({ schema_version: 1, status: 'scored' }),
          },
        ],
        logger: silentLogger,
      });
      const [report] = await sql<
        { status: string; overall_score: number; result: Record<string, unknown> }[]
      >`
        select status, overall_score, result from public.online_reports where id = ${reportId}
      `;
      expect(report).toMatchObject({
        status: 'ready',
        overall_score: 70,
        result: {
          zone: { score: 70 },
          categories: {
            accessibility: { score: null },
            fifteen_minute: { score: null },
            air: { score: null },
            green: { score: 70 },
            noise: { score: null },
          },
          accessibility: { schema_version: 1, status: 'car_only', destinations: [] },
          fifteen_minute: { schema_version: 2, status: 'no_data' },
          air: { schema_version: 1, status: 'no_data' },
        },
      });
    } finally {
      await sql`
        update private.cell_scores set categories = categories - 'accessibility' - 'fifteen_minute'
        where snapshot_id = ${snapshotId}
      `;
    }
  });

  it('stores the declared apartment details on the report row', async () => {
    const reportId = await insertReport(sql, {
      ownerEmail: OWNER_EMAIL,
      ...PIATA_MARE,
      addressText: 'Piața Mare 2, Sibiu',
      locale: 'ro',
      declared: {
        areaM2: 58.5,
        rooms: 3,
        floor: 4,
        buildingFloors: 10,
        hasElevator: false,
        constructionYear: 1978,
      },
    });

    const [row] = await sql<
      {
        area: string;
        rooms: number;
        floor: number;
        building_floors: number;
        has_elevator: boolean;
        year: number;
      }[]
    >`
      select declared_area_m2 as area, declared_rooms as rooms, declared_floor as floor,
        declared_building_floors as building_floors, declared_has_elevator as has_elevator,
        declared_construction_year as year
      from public.online_reports where id = ${reportId}
    `;
    expect(row).toEqual({
      area: '58.50',
      rooms: 3,
      floor: 4,
      building_floors: 10,
      has_elevator: false,
      year: 1978,
    });
  });

  it('runs every registered section on cells without engine data', async () => {
    const reportId = await insertReport(sql, {
      ownerEmail: OWNER_EMAIL,
      ...PIATA_MARE,
      addressText: 'Piața Mare 3, Sibiu',
      locale: 'ro',
    });
    await generateReport({ sql, reportId, sections: REPORT_SECTIONS, logger: silentLogger });

    const [report] = await sql<{ status: string; result: Record<string, unknown> }[]>`
      select status, result from public.online_reports where id = ${reportId}
    `;
    expect(report?.status).toBe('ready');
    for (const key of [
      'accessibility',
      'noise',
      'air',
      'industry',
      'education',
      'health',
      'investment',
    ]) {
      expect(report?.result[key]).toMatchObject({ schema_version: 1, status: 'no_data' });
    }
    for (const key of ['safety', 'fifteen_minute']) {
      expect(report?.result[key]).toMatchObject({ schema_version: 2, status: 'no_data' });
    }
    expect(report?.result.seismic).toMatchObject({
      schema_version: 1,
      status: 'context',
      code: 'P100-1/2013',
      ag_g: 0.2,
      level: 'moderate',
      city: { slug: 'sibiu', ag_g: 0.2 },
    });
  });

  it('marks the report failed with the code of the section that broke', async () => {
    const reportId = await insertReport(sql, {
      ownerEmail: OWNER_EMAIL,
      ...PIATA_MARE,
      addressText: 'Piața Mare 2, Sibiu',
      locale: 'ro',
    });
    await expect(
      generateReport({ sql, reportId, sections: [brokenSection], logger: silentLogger }),
    ).rejects.toMatchObject({ code: 'noise_map_missing' });

    const [report] = await sql<{ status: string; error_code: string }[]>`
      select status, error_code from public.online_reports where id = ${reportId}
    `;
    expect(report).toEqual({ status: 'failed', error_code: 'noise_map_missing' });
  });

  it.each(['green', 'education'] as const)(
    'names the %s section in the stored code for an unexpected failure',
    async (key) => {
      const reportId = await insertReport(sql, {
        ownerEmail: OWNER_EMAIL,
        ...PIATA_MARE,
        addressText: 'Piața Mare 2, Sibiu',
        locale: 'ro',
      });
      const section: ReportSection = {
        key,
        build: () => Promise.reject(new Error('Unexpected section failure')),
      };
      const code = `report_section_${key}_failed`;

      await expect(
        generateReport({ sql, reportId, sections: [section], logger: silentLogger }),
      ).rejects.toMatchObject({ code });

      const [report] = await sql<{ status: string; error_code: string }[]>`
        select status, error_code from public.online_reports where id = ${reportId}
      `;
      expect(report).toEqual({ status: 'failed', error_code: code });
    },
  );

  it('stores the database code when report delivery rolls back on an unexpected SQL error', async () => {
    const reportId = await insertReport(sql, {
      ownerEmail: OWNER_EMAIL,
      ...PIATA_MARE,
      addressText: 'Piața Mare 2, Sibiu',
      locale: 'ro',
    });

    await expect(
      generateReport({
        sql,
        reportId,
        sections: [greenSection],
        logger: silentLogger,
        deliver: async (transaction) => {
          await transaction`select 1 / 0`;
        },
      }),
    ).rejects.toMatchObject({ code: 'report_database_failed' });

    const [report] = await sql<{ status: string; error_code: string; result: unknown }[]>`
      select status, error_code, result from public.online_reports where id = ${reportId}
    `;
    expect(report).toEqual({ status: 'failed', error_code: 'report_database_failed', result: {} });
  });

  it('leaves a report that another run is generating untouched', async () => {
    const reportId = await insertReport(sql, {
      ownerEmail: OWNER_EMAIL,
      ...PIATA_MARE,
      addressText: 'Piața Mare 4, Sibiu',
      locale: 'ro',
    });
    await sql`select private.begin_online_report(${reportId})`;

    await expect(
      generateReport({ sql, reportId, sections: [greenSection], logger: silentLogger }),
    ).rejects.toThrow('report_in_progress');

    const [report] = await sql<{ status: string; error_code: string | null }[]>`
      select status, error_code from public.online_reports where id = ${reportId}
    `;
    expect(report).toEqual({ status: 'generating', error_code: null });
  });

  it('refuses an address outside every covered city and an unknown owner', async () => {
    await expect(
      insertReport(sql, {
        ownerEmail: OWNER_EMAIL,
        latitude: 46.5,
        longitude: 25.5,
        addressText: 'Departe',
        locale: 'ro',
      }),
    ).rejects.toMatchObject({ code: 'outside_coverage' });
    await expect(
      insertReport(sql, {
        ownerEmail: 'nobody@example.test',
        ...PIATA_MARE,
        addressText: 'Piața Mare 3, Sibiu',
        locale: 'ro',
      }),
    ).rejects.toMatchObject({ code: 'report_owner_not_found' });
  });
});
