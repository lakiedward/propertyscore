import { WorkerError } from '../lib/errors.ts';

export function snapshotInterrupted(): WorkerError {
  return new WorkerError('snapshot_interrupted', 'The snapshot build received a stop signal');
}

export function throwIfStopped(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw snapshotInterrupted();
}

export async function cancelOnStop<T>(
  query: PromiseLike<T> & { cancel: () => void },
  signal: AbortSignal | undefined,
): Promise<T> {
  if (!signal) return query;
  const cancel = () => {
    query.cancel();
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    return await query;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
