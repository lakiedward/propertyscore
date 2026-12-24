import type { Sql } from '../db/sql.ts';
import { errorCode, WorkerError } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';
import type { WorkSignal } from './work-signal.ts';

const INSPECTION_BUCKET = 'inspection-media';
const DELETE_TIMEOUT_MS = 30_000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const UNDEFINED_FUNCTION = '42883';

export type DeleteInspectionFile = (path: string) => Promise<void>;

export type InspectionFileStorageOptions = {
  supabaseUrl: string;
  secretKey: string;
  fetch?: typeof fetch;
};

export type CleanupResult = { deleted: number; failed: number; overdue: number };

export function createInspectionFileDeletion(
  options: InspectionFileStorageOptions,
): DeleteInspectionFile {
  const send = options.fetch ?? fetch;
  const url = `${options.supabaseUrl.replace(/\/+$/u, '')}/storage/v1/object/${INSPECTION_BUCKET}`;
  return async (path) => {
    const response = await send(url, {
      method: 'DELETE',
      headers: {
        apikey: options.secretKey,
        authorization: `Bearer ${options.secretKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ prefixes: [path] }),
      signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new WorkerError('inspection_file_delete_failed', 'Storage could not be reached', {
        cause: error,
      });
    });
    await response.body?.cancel();
    if (!response.ok) {
      throw new WorkerError(
        `inspection_file_delete_http_${String(response.status)}`,
        'Storage refused to delete an inspection file',
      );
    }
  };
}

export async function deleteCancelledVisitFiles(
  sql: Sql,
  deleteFile: DeleteInspectionFile,
  stop: AbortSignal,
  logger: Logger,
): Promise<CleanupResult> {
  const result: CleanupResult = { deleted: 0, failed: 0, overdue: 0 };
  const failureCodes = new Set<string>();
  let after: string | null = null;
  while (!stop.aborted) {
    const [file]: { path: string; is_overdue: boolean }[] = await sql<
      { path: string; is_overdue: boolean }[]
    >`select path, is_overdue from private.next_cancelled_visit_file(${after})`;
    if (!file) break;
    after = file.path;
    try {
      await deleteFile(file.path);
      result.deleted += 1;
    } catch (error) {
      result.failed += 1;
      if (file.is_overdue) result.overdue += 1;
      failureCodes.add(errorCode(error));
    }
  }
  if (result.deleted > 0 || result.failed > 0) {
    const details = { ...result, codes: [...failureCodes].join(' ') };
    if (result.overdue > 0) logger.error('cancelled visit files cannot be deleted', details);
    else if (result.failed > 0) logger.warn('cancelled visit files left for the next run', details);
    else logger.info('cancelled visit files deleted', details);
  }
  return result;
}

function isMissingFunction(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === UNDEFINED_FUNCTION;
}

export async function serveCancelledVisitFiles(
  sql: Sql,
  deleteFile: DeleteInspectionFile,
  wait: WorkSignal['wait'],
  stop: AbortSignal,
  logger: Logger,
): Promise<void> {
  while (!stop.aborted) {
    try {
      await deleteCancelledVisitFiles(sql, deleteFile, stop, logger);
    } catch (error) {
      if (isMissingFunction(error)) logger.info('cancelled visit files wait for their migration');
      else logger.error('cancelled visit files unavailable', { code: errorCode(error) });
    }
    await wait(CLEANUP_INTERVAL_MS, stop);
  }
}
