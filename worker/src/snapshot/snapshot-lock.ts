import { setTimeout as delay } from 'node:timers/promises';

import { createSnapshotResumeConnection } from '../db/sql.ts';
import { errorCode, WorkerError } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';

const REHOLD_DELAYS_MS = [1_000, 10_000, 60_000];

export type SnapshotLock = {
  start: (period: string) => Promise<string>;
  close: () => Promise<void>;
};

export function createSnapshotLock(
  databaseUrl: string,
  logger: Logger,
  reholdDelaysMs: readonly number[] = REHOLD_DELAYS_MS,
): SnapshotLock {
  let heldId: string | null = null;
  let isReholding = false;
  const sql = createSnapshotResumeConnection(databaseUrl, () => {
    if (heldId !== null && !isReholding) void rehold(heldId);
  });

  async function hold(snapshotId: string): Promise<boolean> {
    return sql.begin(async (transaction) => {
      await transaction`
        select pg_advisory_xact_lock(hashtext('propertyscore.snapshot') & 2147483647, 0)
      `;
      const held = await transaction`
        select pg_advisory_lock_shared(hashtext('propertyscore.snapshot') & 2147483647, 1)
        from public.score_snapshots
        where id = ${snapshotId} and status = 'building' and uses_worker_lock
      `;
      return held.count === 1;
    });
  }

  async function rehold(snapshotId: string): Promise<void> {
    isReholding = true;
    try {
      for (const delayMs of reholdDelaysMs) {
        await delay(delayMs, undefined, { ref: false });
        if (heldId !== snapshotId) return;
        try {
          const isHeld = await hold(snapshotId);
          logger.warn('snapshot lock connection replaced', {
            snapshot_id: snapshotId,
            held: isHeld,
          });
          return;
        } catch (error) {
          logger.warn('snapshot lock connection lost', {
            snapshot_id: snapshotId,
            code: errorCode(error),
          });
        }
      }
    } finally {
      isReholding = false;
    }
  }

  return {
    async start(period) {
      const [started] = await sql<{ id: string }[]>`
        select private.start_score_snapshot(${period}::date, true) as id
      `;
      if (!started) {
        throw new WorkerError('snapshot_not_started', 'start_score_snapshot returned no snapshot');
      }
      heldId = started.id;
      return started.id;
    },
    async close() {
      heldId = null;
      await sql.end({ timeout: 5 });
    },
  };
}
