import { errorCode, WorkerError } from '../lib/errors.ts';

export function isMissingReportClaimFunction(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === '42883';
}

export function reportStageError(error: unknown, fallbackCode: string): unknown {
  if (errorCode(error) !== 'unknown') return error;
  return new WorkerError(fallbackCode, 'Unexpected failure while generating the report', {
    cause: error,
  });
}
