import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSql, type Sql } from '../db/sql.ts';
import { WorkerError } from '../lib/errors.ts';
import { createLogger } from '../lib/logger.ts';
import {
  createInspectionFileDeletion,
  deleteUnusedInspectionFiles,
  serveUnusedInspectionFiles,
} from './unused-inspection-files.ts';

function recordingLogger() {
  const lines: Record<string, unknown>[] = [];
  const logger = createLogger('debug', (line) => {
    lines.push(JSON.parse(line) as Record<string, unknown>);
  });
  return { lines, logger };
}

const running = () => new AbortController().signal;

describe('createInspectionFileDeletion', () => {
  const deletionWith = (response: () => Promise<Response>) => {
    const fetch = vi.fn<typeof globalThis.fetch>(response);
    const deleteFile = createInspectionFileDeletion({
      supabaseUrl: 'https://example.supabase.co/',
      secretKey: 'sb_secret_test',
      fetch,
    });
    return { fetch, deleteFile };
  };

  it('deletes one exact path through the Storage API', async () => {
    const { fetch, deleteFile } = deletionWith(() =>
      Promise.resolve(new Response('[{"name":"visit/question/lost.webp"}]')),
    );

    await expect(deleteFile('visit/question/lost.webp', running())).resolves.toBe(true);

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://example.supabase.co/storage/v1/object/inspection-media');
    expect(init?.method).toBe('DELETE');
    expect(init?.body).toBe('{"prefixes":["visit/question/lost.webp"]}');
    expect(init?.headers).toMatchObject({ authorization: 'Bearer sb_secret_test' });
  });

  it('does not call an empty list a deletion', async () => {
    const { deleteFile } = deletionWith(() => Promise.resolve(new Response('[]')));

    await expect(deleteFile('visit/question/lost.webp', running())).resolves.toBe(false);
  });

  it('does not take the deletion of another file for its own', async () => {
    const { deleteFile } = deletionWith(() =>
      Promise.resolve(new Response('[{"name":"visit/question/lost-thumb.webp"}]')),
    );

    await expect(deleteFile('visit/question/lost.webp', running())).resolves.toBe(false);
  });

  it('gives up on a Storage that does not answer for 30 seconds', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    const { fetch, deleteFile } = deletionWith(() => Promise.resolve(new Response('[]')));

    await deleteFile('a', running());
    limit.abort();

    expect(timeout).toHaveBeenCalledWith(30_000);
    expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    timeout.mockRestore();
  });

  it('does not trust an answer it cannot read', async () => {
    const { deleteFile } = deletionWith(() => Promise.resolve(new Response('ok')));

    await expect(deleteFile('a', running())).rejects.toMatchObject({
      code: 'inspection_file_delete_unreadable',
    });
  });

  it('gives up at once when the service stops', async () => {
    const stop = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const deleteFile = createInspectionFileDeletion({
      supabaseUrl: 'https://example.supabase.co',
      secretKey: 'sb_secret_test',
      fetch,
    });

    const deletion = deleteFile('a', stop.signal);
    stop.abort();

    await expect(deletion).rejects.toMatchObject({ code: 'inspection_file_delete_failed' });
  });

  it('reports a refusal and an unreachable Storage with a code', async () => {
    const refused = deletionWith(() => Promise.resolve(new Response('{}', { status: 503 })));
    const unreachable = deletionWith(() => Promise.reject(new TypeError('fetch failed')));

    await expect(refused.deleteFile('a', running())).rejects.toMatchObject({
      code: 'inspection_file_delete_http_503',
    });
    await expect(unreachable.deleteFile('a', running())).rejects.toMatchObject({
      code: 'inspection_file_delete_failed',
    });
  });
});

describe('serveUnusedInspectionFiles', () => {
  const failingSql = (error: Error) => vi.fn(() => Promise.reject(error)) as unknown as Sql;

  it('waits for its migration without an error and tries again', async () => {
    const { lines, logger } = recordingLogger();
    const stop = new AbortController();
    const wait = vi.fn(() => {
      if (wait.mock.calls.length === 2) stop.abort();
      return Promise.resolve();
    });
    const missing = Object.assign(new Error('function does not exist'), { code: '42883' });

    await serveUnusedInspectionFiles(failingSql(missing), vi.fn(), wait, stop.signal, logger);

    expect(wait).toHaveBeenCalledTimes(2);
    expect(lines.map(({ level }) => level)).toEqual(['info', 'info']);
  });

  it('survives an unreachable database', async () => {
    const { lines, logger } = recordingLogger();
    const stop = new AbortController();
    const wait = vi.fn(() => {
      stop.abort();
      return Promise.resolve();
    });

    await serveUnusedInspectionFiles(
      failingSql(new Error('connection lost')),
      vi.fn(),
      wait,
      stop.signal,
      logger,
    );

    expect(lines).toMatchObject([{ level: 'error', code: 'unknown' }]);
  });
});

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('deleteUnusedInspectionFiles', () => {
  const ownerId = randomUUID();
  const propertyId = randomUUID();
  const cancelledId = randomUUID();
  const openId = randomUUID();
  const lost = [`${cancelledId}/question/a.webp`, `${cancelledId}/signature/b.png`];
  const kept = `${openId}/question/c.webp`;
  const openSignature = `${openId}/signature/d.png`;
  let sql: Sql;

  const removeObject = async (path: string) => {
    await sql.begin(async (transaction) => {
      await transaction`select set_config('storage.allow_delete_query', 'true', true)`;
      await transaction`delete from storage.objects where bucket_id = 'inspection-media' and name = ${path}`;
    });
  };
  const deleteObject = async (path: string) => {
    await removeObject(path);
    return true;
  };
  const storedPaths = async () => {
    const rows = await sql<{ name: string }[]>`
      select name from storage.objects
      where bucket_id = 'inspection-media' and name = any(${[...lost, kept]}) order by name
    `;
    return rows.map(({ name }) => name);
  };

  beforeAll(async () => {
    sql = createSql(databaseUrl ?? '');
    await sql`insert into auth.users (id, email) values (${ownerId}, 'cancelled-files@example.test')`;
    await sql`
      insert into public.properties (
        id, owner_id, city_id, address_text, latitude, longitude, property_type, area_m2
      )
      select ${propertyId}, ${ownerId}, id, 'Test Files Address', 45, 20, 'apartment', 50
      from public.cities where slug = 'timisoara'
    `;
    await sql`
      insert into public.inspections (
        id, property_id, requested_by, status, starts_at, ends_at, cancelled_at,
        access_mode, access_name, access_phone, payment_method
      )
      select visit.id::uuid, ${propertyId}, ${ownerId}, visit.status::public.inspection_status,
        now() + interval '2 days', now() + interval '2 days 2 hours', visit.cancelled_at::timestamptz,
        (enum_range(null::public.inspection_access_mode))[1], 'Test Client', '+40700000000',
        (enum_range(null::public.inspection_payment_method))[1]
      from (values
        (${cancelledId}, 'cancelled', now() - interval '3 days'),
        (${openId}, 'scheduled', null)
      ) as visit (id, status, cancelled_at)
    `;
  });

  beforeEach(async () => {
    for (const path of [...lost, kept]) {
      await sql`insert into storage.objects (bucket_id, name) values ('inspection-media', ${path})`;
    }
  });

  afterEach(async () => {
    for (const path of [...lost, kept, openSignature]) await removeObject(path);
  });

  afterAll(async () => {
    await sql`delete from public.inspections where property_id = ${propertyId}`;
    await sql`delete from auth.users where id = ${ownerId}`;
    await sql.end({ timeout: 5 });
  });

  it('deletes only the files of the cancelled visit and logs no path', async () => {
    const { lines, logger } = recordingLogger();

    const result = await deleteUnusedInspectionFiles(sql, deleteObject, running(), logger);

    expect(result).toEqual({ deleted: 2, gone: 0, failed: 0, overdue: 0 });
    expect(await storedPaths()).toEqual([kept]);
    expect(lines).toMatchObject([{ level: 'info', deleted: 2, failed: 0 }]);
    expect(JSON.stringify(lines)).not.toContain(cancelledId);
  });

  it('deletes a signature that an open visit has not used for a day', async () => {
    const { logger } = recordingLogger();
    await sql`
      insert into storage.objects (bucket_id, name, created_at)
      values ('inspection-media', ${openSignature}, now() - interval '25 hours')
    `;
    const deleteFile = vi.fn(deleteObject);

    const result = await deleteUnusedInspectionFiles(sql, deleteFile, running(), logger);

    expect(result).toEqual({ deleted: 3, gone: 0, failed: 0, overdue: 0 });
    expect(deleteFile.mock.calls.map(([path]) => path)).toContain(openSignature);
    expect(await storedPaths()).toEqual([kept]);
  });

  it('names the failure when the database cannot say whether the file stayed', async () => {
    const { lines, logger } = recordingLogger();
    const answers = [
      Promise.resolve([{ path: 'visit/question/a.webp', is_overdue: false }]),
      Promise.reject(new Error('connection lost')),
      Promise.resolve([]),
    ];
    const flaky = vi.fn(() => answers.shift()) as unknown as Sql;

    const result = await deleteUnusedInspectionFiles(
      flaky,
      () => Promise.resolve(false),
      running(),
      logger,
    );

    expect(result.failed).toBe(1);
    expect(lines).toMatchObject([{ level: 'warn', codes: 'inspection_file_check_failed' }]);
  });

  it('goes past a failed deletion and finishes it in the next run', async () => {
    const { lines, logger } = recordingLogger();
    const failOnce = vi
      .fn(deleteObject)
      .mockRejectedValueOnce(new WorkerError('inspection_file_delete_http_503', 'Storage refused'));

    const first = await deleteUnusedInspectionFiles(sql, failOnce, running(), logger);

    expect(first).toEqual({ deleted: 1, gone: 0, failed: 1, overdue: 0 });
    expect(await storedPaths()).toEqual([lost[0], kept].sort());
    expect(lines).toMatchObject([{ level: 'warn', codes: 'inspection_file_delete_http_503' }]);

    const second = await deleteUnusedInspectionFiles(sql, failOnce, running(), logger);

    expect(second).toEqual({ deleted: 1, gone: 0, failed: 0, overdue: 0 });
    expect(await storedPaths()).toEqual([kept]);
  });

  it('deletes an upload that ended after an earlier run', async () => {
    const { logger } = recordingLogger();
    await deleteUnusedInspectionFiles(sql, deleteObject, running(), logger);
    await sql`insert into storage.objects (bucket_id, name) values ('inspection-media', ${lost[0] ?? ''})`;

    const result = await deleteUnusedInspectionFiles(sql, deleteObject, running(), logger);

    expect(result.deleted).toBe(1);
    expect(await storedPaths()).toEqual([kept]);
  });

  it('logs an error for a file that could not be deleted for a day', async () => {
    const { lines, logger } = recordingLogger();
    await sql`
      update storage.objects set created_at = now() - interval '2 days'
      where bucket_id = 'inspection-media' and name = ${lost[0] ?? ''}
    `;
    const refuse = () => Promise.reject(new WorkerError('refused', 'Storage refused'));

    const result = await deleteUnusedInspectionFiles(sql, refuse, running(), logger);

    expect(result).toEqual({ deleted: 0, gone: 0, failed: 2, overdue: 1 });
    expect(lines).toMatchObject([{ level: 'error', overdue: 1, codes: 'refused' }]);
  });

  it('counts a file that Storage kept as failed, and as overdue after a day', async () => {
    const { lines, logger } = recordingLogger();
    const keyWithoutAccess = createInspectionFileDeletion({
      supabaseUrl: 'https://example.supabase.co',
      secretKey: 'sb_publishable_test',
      fetch: () => Promise.resolve(new Response('[]')),
    });
    await sql`
      update storage.objects set created_at = now() - interval '2 days'
      where bucket_id = 'inspection-media' and name = ${lost[0] ?? ''}
    `;

    const result = await deleteUnusedInspectionFiles(sql, keyWithoutAccess, running(), logger);

    expect(result).toEqual({ deleted: 0, gone: 0, failed: 2, overdue: 1 });
    expect(await storedPaths()).toHaveLength(3);
    expect(lines).toMatchObject([{ level: 'error', codes: 'inspection_file_not_deleted' }]);
  });

  it('counts a file that another instance deleted as gone', async () => {
    const { lines, logger } = recordingLogger();
    const deletedElsewhere = async (path: string) => {
      await removeObject(path);
      return false;
    };

    const result = await deleteUnusedInspectionFiles(sql, deletedElsewhere, running(), logger);

    expect(result).toEqual({ deleted: 0, gone: 2, failed: 0, overdue: 0 });
    expect(lines).toMatchObject([{ level: 'info', deleted: 0, gone: 2 }]);
  });

  it('does not count a deletion interrupted by the stop as failed', async () => {
    const { lines, logger } = recordingLogger();
    const stop = new AbortController();
    const interrupted = () => {
      stop.abort();
      return Promise.reject(new WorkerError('inspection_file_delete_failed', 'aborted'));
    };

    const result = await deleteUnusedInspectionFiles(sql, interrupted, stop.signal, logger);

    expect(result).toEqual({ deleted: 0, gone: 0, failed: 0, overdue: 0 });
    expect(lines).toEqual([]);
  });

  it('stops between two files when the service stops', async () => {
    const stop = new AbortController();
    const deleteAndStop = async (path: string) => {
      await removeObject(path);
      stop.abort();
      return true;
    };

    const result = await deleteUnusedInspectionFiles(
      sql,
      deleteAndStop,
      stop.signal,
      recordingLogger().logger,
    );

    expect(result.deleted).toBe(1);
    expect(await storedPaths()).toHaveLength(2);
  });
});
