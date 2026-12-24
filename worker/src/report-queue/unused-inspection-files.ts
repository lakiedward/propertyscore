import { z } from 'zod';

import type { Sql } from '../db/sql.ts';
import { errorCode, WorkerError } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';
import type { WorkSignal } from './work-signal.ts';

const INSPECTION_BUCKET = 'inspection-media';
const DELETE_TIMEOUT_MS = 30_000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const UNDEFINED_FUNCTION = '42883';

const deletedFilesSchema = z.array(z.object({ name: z.string() }));

export type DeleteInspectionFile = (path: string, stop: AbortSignal) => Promise<boolean>;

export type InspectionFileStorageOptions = {
  supabaseUrl: string;
  secretKey: string;
  fetch?: typeof fetch;
};

export type CleanupResult = {
  deleted: number;
  gone: number;
  failed: number;
  overdue: number;
};

export function createInspectionFileDeletion(
  options: InspectionFileStorageOptions,
): DeleteInspectionFile {
  const send = options.fetch ?? fetch;
  const url = `${options.supabaseUrl.replace(/\/+$/u, '')}/storage/v1/object/${INSPECTION_BUCKET}`;
  return async (path, stop) => {
    const response = await send(url, {
      method: 'DELETE',
      headers: {
        apikey: options.secretKey,
        authorization: `Bearer ${options.secretKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ prefixes: [path] }),
      signal: AbortSignal.any([stop, AbortSignal.timeout(DELETE_TIMEOUT_MS)]),
    }).catch((error: unknown) => {
      throw new WorkerError('inspection_file_delete_failed', 'Storage could not be reached', {
        cause: error,
      });
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new WorkerError(
        `inspection_file_delete_http_${String(response.status)}`,
        'Storage refused to delete an inspection file',
      );
    }
    const files = deletedFilesSchema.safeParse(await response.json().catch(() => null));
    if (!files.success) {
      throw new WorkerError(
        'inspection_file_delete_unreadable',
        'Storage answered a deletion without the list of deleted files',
      );
    }
    return files.data.some(({ name }) => name === path);
  };
}

async function isStored(sql: Sql, path: string): Promise<boolean> {
  const [file] = await sql<{ stored: boolean }[]>`
    select exists (
      select 1 from storage.objects where bucket_id = ${INSPECTION_BUCKET} and name = ${path}
    ) as stored
  `.catch((error: unknown) => {
    throw new WorkerError(
      'inspection_file_check_failed',
      'The database could not tell whether Storage kept the file',
      { cause: error },
    );
  });
  return file?.stored ?? true;
}

export async function deleteUnusedInspectionFiles(
  sql: Sql,
  deleteFile: DeleteInspectionFile,
  stop: AbortSignal,
  logger: Logger,
): Promise<CleanupResult> {
  const result: CleanupResult = { deleted: 0, gone: 0, failed: 0, overdue: 0 };
  const failureCodes = new Set<string>();
  const isRunning = () => !stop.aborted;
  let after: string | null = null;
  while (isRunning()) {
    const [file]: { path: string; is_overdue: boolean }[] = await sql<
      { path: string; is_overdue: boolean }[]
    >`select path, is_overdue from private.next_unused_inspection_file(${after})`;
    if (!file) break;
    after = file.path;
    try {
      if (await deleteFile(file.path, stop)) {
        result.deleted += 1;
      } else if (await isStored(sql, file.path)) {
        throw new WorkerError(
          'inspection_file_not_deleted',
          'Storage accepted the deletion but kept the file, as it does for a key without access',
        );
      } else {
        result.gone += 1;
      }
    } catch (error) {
      if (!isRunning()) break;
      result.failed += 1;
      if (file.is_overdue) result.overdue += 1;
      failureCodes.add(errorCode(error));
    }
  }
  if (result.deleted > 0 || result.gone > 0 || result.failed > 0) {
    const details = { ...result, codes: [...failureCodes].join(' ') };
    if (result.overdue > 0) logger.error('unused inspection files cannot be deleted', details);
    else if (result.failed > 0)
      logger.warn('unused inspection files left for the next run', details);
    else logger.info('unused inspection files deleted', details);
  }
  return result;
}

function isMissingFunction(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === UNDEFINED_FUNCTION;
}

export async function serveUnusedInspectionFiles(
  sql: Sql,
  deleteFile: DeleteInspectionFile,
  wait: WorkSignal['wait'],
  stop: AbortSignal,
  logger: Logger,
): Promise<void> {
  while (!stop.aborted) {
    try {
      await deleteUnusedInspectionFiles(sql, deleteFile, stop, logger);
    } catch (error) {
      if (isMissingFunction(error)) logger.info('unused inspection files wait for their migration');
      else logger.error('unused inspection files unavailable', { code: errorCode(error) });
    }
    await wait(CLEANUP_INTERVAL_MS, stop);
  }
}
