import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSql, type Sql } from '../db/sql.ts';
import { WorkerError } from '../lib/errors.ts';
import { createLogger } from '../lib/logger.ts';
import {
  createListingPhotoFiles,
  hideListingPhotos,
  type ListingPhotoFiles,
  serveListingPrivacy,
} from './listing-privacy.ts';

function recordingLogger() {
  const lines: Record<string, unknown>[] = [];
  const logger = createLogger('debug', (line) => {
    lines.push(JSON.parse(line) as Record<string, unknown>);
  });
  return { lines, logger };
}

const running = () => new AbortController().signal;

describe('createListingPhotoFiles', () => {
  const filesWith = (response: () => Promise<Response>) => {
    const fetch = vi.fn<typeof globalThis.fetch>(response);
    const files = createListingPhotoFiles({
      supabaseUrl: 'https://example.supabase.co/',
      secretKey: 'sb_secret_test',
      fetch,
    });
    return { fetch, files };
  };

  it('renames and deletes files through the Storage API', async () => {
    const { fetch, files } = filesWith(() => Promise.resolve(new Response('{}')));

    await files.move('owner/listing/a.webp', 'owner/listing/b.webp', running());
    await files.remove(['owner/listing/a.webp'], running());

    const [move, remove] = fetch.mock.calls;
    expect(move?.[0]).toBe('https://example.supabase.co/storage/v1/object/move');
    expect(move?.[1]).toMatchObject({
      method: 'POST',
      headers: { authorization: 'Bearer sb_secret_test' },
      body: '{"bucketId":"listing-photos","sourceKey":"owner/listing/a.webp","destinationKey":"owner/listing/b.webp"}',
    });
    expect(remove?.[0]).toBe('https://example.supabase.co/storage/v1/object/listing-photos');
    expect(remove?.[1]).toMatchObject({
      method: 'DELETE',
      body: '{"prefixes":["owner/listing/a.webp"]}',
    });
  });

  it('reports a refusal and an unreachable Storage with a code', async () => {
    const refused = filesWith(() => Promise.resolve(new Response('{}', { status: 503 })));
    const unreachable = filesWith(() => Promise.reject(new TypeError('fetch failed')));

    await expect(refused.files.remove(['a'], running())).rejects.toMatchObject({
      code: 'listing_photo_storage_http_503',
    });
    await expect(unreachable.files.move('a', 'b', running())).rejects.toMatchObject({
      code: 'listing_photo_storage_unreachable',
    });
  });
});

describe('serveListingPrivacy', () => {
  const failingSql = (error: Error) => vi.fn(() => Promise.reject(error)) as unknown as Sql;
  const files: ListingPhotoFiles = { move: vi.fn(), remove: vi.fn() };

  it('waits for its migration, says so once and tries again', async () => {
    const { lines, logger } = recordingLogger();
    const stop = new AbortController();
    const wait = vi.fn(() => {
      if (wait.mock.calls.length === 2) stop.abort();
      return Promise.resolve();
    });
    const missing = Object.assign(new Error('function does not exist'), { code: '42883' });

    await serveListingPrivacy(failingSql(missing), files, wait, stop.signal, logger);

    expect(wait).toHaveBeenCalledTimes(2);
    expect(lines.map(({ level }) => level)).toEqual(['info']);
  });

  it('survives an unreachable database', async () => {
    const { lines, logger } = recordingLogger();
    const stop = new AbortController();
    const wait = vi.fn(() => {
      stop.abort();
      return Promise.resolve();
    });

    await serveListingPrivacy(failingSql(new Error('lost')), files, wait, stop.signal, logger);

    expect(lines.map(({ level }) => level)).toEqual(['error', 'error']);
  });
});

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('hideListingPhotos', () => {
  const ownerId = randomUUID();
  const listingId = randomUUID();
  const folder = `${ownerId}/${listingId}`;
  const oldFiles = [`${folder}/a.webp`, `${folder}/a-medium.webp`, `${folder}/a-thumb.webp`];
  let sql: Sql;

  const withStorage = async (change: (transaction: Sql) => Promise<unknown>) => {
    await sql.begin(async (transaction) => {
      await transaction`select set_config('storage.allow_delete_query', 'true', true)`;
      await change(transaction as unknown as Sql);
    });
  };
  const files: ListingPhotoFiles = {
    move: (from, to) =>
      withStorage(
        (transaction) => transaction`
          update storage.objects set name = ${to} where bucket_id = 'listing-photos' and name = ${from}
        `,
      ),
    remove: (paths) =>
      withStorage(
        (transaction) => transaction`
          delete from storage.objects where bucket_id = 'listing-photos' and name = any(${paths})
        `,
      ),
  };
  const storedNames = async () => {
    const rows = await sql<{ name: string }[]>`
      select name from storage.objects
      where bucket_id = 'listing-photos' and name like ${`${ownerId}/%`} order by name
    `;
    return rows.map(({ name }) => name);
  };
  const photoPaths = async () => {
    const rows = await sql<{ path: string }[]>`
      select path from public.listing_photos where listing_id = ${listingId}
    `;
    return rows.map(({ path }) => path);
  };
  const waiting = async () => {
    const rows =
      await sql`select 1 from private.listing_photo_moves where path like ${`${ownerId}/%`}`;
    return rows.length;
  };
  const withdraw = () => sql`
    update public.listings set status = 'rejected' where id = ${listingId}
  `;

  beforeAll(async () => {
    sql = createSql(databaseUrl ?? '');
    await sql`insert into auth.users (id, email) values (${ownerId}, 'listing-privacy@example.test')`;
  });

  beforeEach(async () => {
    await sql`
      insert into public.listings (
        id, owner_id, status, transaction, title, street_label, city, rooms, area_m2, price, currency,
        latitude, longitude, submitted_at, published_at
      ) values (
        ${listingId}, ${ownerId}, 'approved', 'sale', 'Test', 'Str. Test 1', 'Timișoara', 2, 50, 90000,
        'EUR', 45.75, 21.22, now(), now()
      )
    `;
    await sql`
      insert into public.listing_photos (listing_id, owner_id, path, position)
      values (${listingId}, ${ownerId}, ${oldFiles[0] ?? ''}, 0)
    `;
    for (const name of oldFiles) {
      await sql`insert into storage.objects (bucket_id, name) values ('listing-photos', ${name})`;
    }
  });

  afterEach(async () => {
    await sql`delete from public.listings where id = ${listingId}`;
    await files.remove(await storedNames(), running());
    await sql`delete from private.listing_photo_moves where path like ${`${ownerId}/%`}`;
  });

  afterAll(async () => {
    await sql`delete from auth.users where id = ${ownerId}`;
    await sql.end({ timeout: 5 });
  });

  it('leaves the photos of a public listing alone', async () => {
    await hideListingPhotos(sql, files, running(), recordingLogger().logger);

    expect(await storedNames()).toEqual([...oldFiles].sort());
    expect(await photoPaths()).toEqual([oldFiles[0]]);
  });

  it('renames the photo and its smaller versions, keeps the photo and logs no path', async () => {
    const { lines, logger } = recordingLogger();
    await withdraw();

    const result = await hideListingPhotos(sql, files, running(), logger);

    const [path = ''] = await photoPaths();
    const base = path.replace('.webp', '');
    expect(result).toMatchObject({ failed: 0 });
    expect(path).not.toBe(oldFiles[0]);
    expect(await storedNames()).toEqual([`${base}-medium.webp`, `${base}-thumb.webp`, path].sort());
    expect(await waiting()).toBe(0);
    expect(JSON.stringify(lines)).not.toContain(ownerId);
  });

  it('goes on after a rename that stopped halfway', async () => {
    const { lines, logger } = recordingLogger();
    await withdraw();
    const move = vi
      .fn(files.move)
      .mockImplementationOnce(files.move)
      .mockRejectedValueOnce(new WorkerError('listing_photo_storage_http_503', 'refused'));

    const first = await hideListingPhotos(sql, { ...files, move }, running(), logger);

    expect(first.failed).toBe(1);
    expect(await photoPaths()).toEqual([oldFiles[0]]);
    expect(lines).toMatchObject([{ level: 'warn', codes: 'listing_photo_storage_http_503' }]);

    await hideListingPhotos(sql, { ...files, move }, running(), logger);

    const names = await storedNames();
    expect(names).toHaveLength(3);
    expect(names.filter((name) => oldFiles.includes(name))).toEqual([]);
    expect(names).toContain((await photoPaths())[0]);
  });

  it('deletes the files of a deleted listing', async () => {
    await sql`delete from public.listings where id = ${listingId}`;

    await hideListingPhotos(sql, files, running(), recordingLogger().logger);

    expect(await storedNames()).toEqual([]);
    expect(await waiting()).toBe(0);
  });

  it('deletes both files when the owner removes the photo during the rename', async () => {
    await withdraw();
    const move = async (from: string, to: string) => {
      await files.move(from, to, running());
      await sql`delete from public.listing_photos where listing_id = ${listingId}`;
    };

    await hideListingPhotos(sql, { ...files, move }, running(), recordingLogger().logger);
    await hideListingPhotos(sql, files, running(), recordingLogger().logger);

    expect(await storedNames()).toEqual([]);
    expect(await waiting()).toBe(0);
  });

  it('reports a file that Storage kept, as an error after an hour', async () => {
    const { lines, logger } = recordingLogger();
    await withdraw();
    await sql`
      update private.listing_photo_moves set created_at = now() - interval '2 hours'
      where path like ${`${ownerId}/%`}
    `;
    const keep = { move: () => Promise.resolve(), remove: () => Promise.resolve() };

    const result = await hideListingPhotos(sql, keep, running(), logger);

    expect(result.overdue).toBe(1);
    expect(lines).toMatchObject([{ level: 'error', codes: 'listing_photo_still_stored' }]);
    expect(await waiting()).toBe(1);
  });
});
