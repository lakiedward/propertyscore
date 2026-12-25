import { z } from 'zod';

import type { Sql } from '../db/sql.ts';
import { errorCode, WorkerError } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';
import type { WorkSignal } from './work-signal.ts';

const LISTING_PHOTOS_BUCKET = 'listing-photos';
const REQUEST_TIMEOUT_MS = 30_000;
const CHECK_INTERVAL_MS = 60_000;
const UNDEFINED_FUNCTION = '42883';
const PHOTO_VARIANTS = ['', '-medium', '-thumb'] as const;

const moveSchema = z.object({
  path: z.string(),
  new_path: z.string().nullable(),
  is_used: z.boolean(),
  is_overdue: z.boolean(),
});

type ListingPhotoMove = z.infer<typeof moveSchema>;

export type ListingPhotoFiles = {
  move: (from: string, to: string, stop: AbortSignal) => Promise<void>;
  remove: (paths: string[], stop: AbortSignal) => Promise<void>;
};

export type ListingPhotoFilesOptions = {
  supabaseUrl: string;
  secretKey: string;
  fetch?: typeof fetch;
};

export type HiddenPhotosResult = { hidden: number; failed: number; overdue: number };

export function createListingPhotoFiles(options: ListingPhotoFilesOptions): ListingPhotoFiles {
  const send = options.fetch ?? fetch;
  const objectUrl = `${options.supabaseUrl.replace(/\/+$/u, '')}/storage/v1/object`;

  async function request(method: 'POST' | 'DELETE', url: string, body: object, stop: AbortSignal) {
    const response = await send(url, {
      method,
      headers: {
        apikey: options.secretKey,
        authorization: `Bearer ${options.secretKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.any([stop, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    }).catch((error: unknown) => {
      throw new WorkerError('listing_photo_storage_unreachable', 'Storage could not be reached', {
        cause: error,
      });
    });
    await response.body?.cancel();
    if (!response.ok) {
      throw new WorkerError(
        `listing_photo_storage_http_${String(response.status)}`,
        'Storage refused to change a listing photo',
      );
    }
  }

  return {
    move: (from, to, stop) =>
      request(
        'POST',
        `${objectUrl}/move`,
        { bucketId: LISTING_PHOTOS_BUCKET, sourceKey: from, destinationKey: to },
        stop,
      ),
    remove: (paths, stop) =>
      request('DELETE', `${objectUrl}/${LISTING_PHOTOS_BUCKET}`, { prefixes: paths }, stop),
  };
}

function variantPaths(path: string): string[] {
  return PHOTO_VARIANTS.map((variant) => path.replace(/(\.[^./]+)?$/u, `${variant}$1`));
}

async function storedFiles(sql: Sql, paths: string[]): Promise<Set<string>> {
  const files = await sql<{ name: string }[]>`
    select name from storage.objects
    where bucket_id = ${LISTING_PHOTOS_BUCKET} and name = any(${paths})
  `;
  return new Set(files.map(({ name }) => name));
}

async function hidePhoto(
  sql: Sql,
  files: ListingPhotoFiles,
  photo: ListingPhotoMove,
  stop: AbortSignal,
): Promise<void> {
  const isReusedPhoto = photo.new_path === null && photo.is_used;
  const isRemovedPhoto = photo.new_path !== null && !photo.is_used;
  if (!isReusedPhoto && !isRemovedPhoto) {
    const oldPaths = variantPaths(photo.path);
    const newPaths = photo.new_path === null ? [] : variantPaths(photo.new_path);
    const stored = await storedFiles(sql, [...oldPaths, ...newPaths]);
    const leftovers: string[] = [];
    for (const [index, oldPath] of oldPaths.entries()) {
      if (!stored.has(oldPath)) continue;
      const newPath = newPaths[index];
      if (newPath === undefined || stored.has(newPath)) leftovers.push(oldPath);
      else await files.move(oldPath, newPath, stop);
    }
    if (leftovers.length > 0) await files.remove(leftovers, stop);
    if ((await storedFiles(sql, oldPaths)).size > 0) {
      throw new WorkerError(
        'listing_photo_still_stored',
        'Storage accepted the change but kept the old file, as it does for a key without access',
      );
    }
  }
  await sql`select private.finish_listing_photo_move(${photo.path})`;
}

export async function hideListingPhotos(
  sql: Sql,
  files: ListingPhotoFiles,
  stop: AbortSignal,
  logger: Logger,
): Promise<HiddenPhotosResult> {
  const result: HiddenPhotosResult = { hidden: 0, failed: 0, overdue: 0 };
  const failureCodes = new Set<string>();
  const isRunning = () => !stop.aborted;
  let after: string | null = null;
  while (isRunning()) {
    const [row]: unknown[] = await sql<object[]>`
      select path, new_path, is_used, is_overdue from private.next_listing_photo_move(${after})
    `;
    if (!row) break;
    const photo = moveSchema.parse(row);
    after = photo.path;
    try {
      await hidePhoto(sql, files, photo, stop);
      result.hidden += 1;
    } catch (error) {
      if (!isRunning()) break;
      result.failed += 1;
      if (photo.is_overdue) result.overdue += 1;
      failureCodes.add(errorCode(error));
    }
  }
  if (result.hidden > 0 || result.failed > 0) {
    const details = { ...result, codes: [...failureCodes].join(' ') };
    if (result.overdue > 0) logger.error('listing photos are still public', details);
    else if (result.failed > 0) logger.warn('listing photos left for the next run', details);
    else logger.info('listing photos hidden', details);
  }
  return result;
}

function isMissingFunction(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === UNDEFINED_FUNCTION;
}

export async function serveListingPrivacy(
  sql: Sql,
  files: ListingPhotoFiles,
  wait: WorkSignal['wait'],
  stop: AbortSignal,
  logger: Logger,
): Promise<void> {
  let isWaitingForMigration = false;
  const run = async (task: () => Promise<unknown>) => {
    try {
      await task();
    } catch (error) {
      if (!isMissingFunction(error)) {
        logger.error('listing privacy unavailable', { code: errorCode(error) });
      } else if (!isWaitingForMigration) {
        isWaitingForMigration = true;
        logger.info('listing privacy waits for its migration');
      }
    }
  };
  while (!stop.aborted) {
    await run(() => sql`select private.purge_listing_phone_views()`);
    await run(() => hideListingPhotos(sql, files, stop, logger));
    await wait(CHECK_INTERVAL_MS, stop);
  }
}
