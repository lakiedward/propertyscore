import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSql, type Sql } from '../db/sql.ts';
import { createLogger } from '../lib/logger.ts';
import { createSnapshotLock } from './snapshot-lock.ts';

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('snapshot lock against the local database', () => {
  let sql: Sql;
  const created: string[] = [];

  const holders = async () => {
    const rows = await sql<{ pid: number }[]>`
      select pid from private.score_snapshot_lock_holders() holder(pid)
    `;
    return rows.map((row) => row.pid);
  };
  const openLock = (lines: string[] = []) =>
    createSnapshotLock(
      databaseUrl ?? '',
      createLogger('info', (line) => lines.push(line)),
      [10, 100],
    );

  beforeAll(() => {
    sql = createSql(databaseUrl ?? '');
  });

  afterAll(async () => {
    if (created.length > 0) {
      await sql`delete from public.score_snapshots where id in ${sql(created)}`;
    }
    await sql.end({ timeout: 5 });
  });

  it('is held from the start of the snapshot until it is closed', async () => {
    const lock = openLock();
    try {
      created.push(await lock.start('2099-01-01'));
      expect(await holders()).toHaveLength(1);
      await expect(sql`select private.start_score_snapshot('2099-02-01')`).rejects.toMatchObject({
        message: 'snapshot_already_building',
      });
    } finally {
      await lock.close();
    }
    await expect.poll(holders).toEqual([]);
  });

  it('is taken again on a new connection while its snapshot is still building', async () => {
    const lines: string[] = [];
    const lock = openLock(lines);
    try {
      const snapshotId = await lock.start('2099-03-01');
      created.push(snapshotId);
      const [first] = await holders();
      await sql`select pg_terminate_backend(${first ?? 0})`;

      await expect
        .poll(async () => (await holders()).filter((pid) => pid !== first))
        .toHaveLength(1);
      expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>)).toContainEqual(
        expect.objectContaining({
          message: 'snapshot lock connection replaced',
          snapshot_id: snapshotId,
          held: true,
        }),
      );
    } finally {
      await lock.close();
    }
  });

  it('is not taken again once another build replaced its snapshot', async () => {
    const lines: string[] = [];
    const lock = openLock(lines);
    try {
      const snapshotId = await lock.start('2099-04-01');
      created.push(snapshotId);
      const [first] = await holders();
      await sql`
        update public.score_snapshots
        set status = 'failed', finished_at = now(), error_code = 'abandoned'
        where id = ${snapshotId}
      `;
      await sql`select pg_terminate_backend(${first ?? 0})`;

      await expect.poll(() => lines.length).toBeGreaterThan(0);
      expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ held: false, snapshot_id: snapshotId });
      expect(await holders()).toEqual([]);
    } finally {
      await lock.close();
    }
  });
});
