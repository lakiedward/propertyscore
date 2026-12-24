import { bucharestDay } from '@/lib/bucharest-time';
import { shiftDateKey } from '@/lib/date-keys';
import type { CancelledInspection } from './inspection.types';

const HOUR_MS = 3_600_000;

const LATE_NOTICE_MS = 24 * HOUR_MS;

const LATE_WINDOW_MS = 49 * HOUR_MS;

export type LateCancellationDay = 'today' | 'tomorrow';

function timeOf(moment: string): number {
  return new Date(moment).getTime();
}

export function isBeforeLateWindow(cancelledAt: string, now: Date): boolean {
  return timeOf(cancelledAt) < now.getTime() - LATE_WINDOW_MS;
}

export function lateCancellationDay(startsAt: string, now: Date): LateCancellationDay {
  return bucharestDay(new Date(startsAt)) === bucharestDay(now) ? 'today' : 'tomorrow';
}

function isLateCancellation(visit: CancelledInspection, now: Date): boolean {
  const startsAt = timeOf(visit.starts_at);
  const cancelledAt = timeOf(visit.cancelled_at);
  const visitDay = bucharestDay(new Date(startsAt));
  return (
    visit.inspector_name !== null &&
    visit.started_at === null &&
    visit.cancel_code !== 'consent_refused' &&
    cancelledAt < startsAt &&
    (startsAt - cancelledAt < LATE_NOTICE_MS || bucharestDay(new Date(cancelledAt)) === visitDay) &&
    visitDay >= bucharestDay(now) &&
    visitDay <= shiftDateKey(bucharestDay(now), 1)
  );
}

export function lateCancellations(
  visits: readonly CancelledInspection[],
  now: Date,
): CancelledInspection[] {
  const isPast = (visit: CancelledInspection) => timeOf(visit.starts_at) < now.getTime();
  return visits
    .filter((visit) => isLateCancellation(visit, now))
    .sort(
      (first, second) =>
        Number(isPast(first)) - Number(isPast(second)) ||
        timeOf(first.starts_at) - timeOf(second.starts_at),
    );
}
