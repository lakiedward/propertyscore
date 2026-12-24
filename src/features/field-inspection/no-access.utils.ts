import { bucharestDay, bucharestInstant, bucharestTime } from '@/lib/bucharest-time';
import type { WorkspaceInspection } from './field-inspection.types';
import type { NoAccessReason, UnsentCall } from './no-access.types';

const MINUTE_MS = 60_000;

const ACCESS_WAIT_MS = 15 * MINUTE_MS;

const CLOSED_VISIT_REASONS: ReadonlySet<string> = new Set<NoAccessReason>([
  'told_cancelled',
  'unsafe',
]);

const REASONS_WITHOUT_WAIT: ReadonlySet<string> = new Set<NoAccessReason>([
  'entry_refused',
  'told_cancelled',
  'unsafe',
]);

export function isMarkedWithoutAccess(inspection: Pick<WorkspaceInspection, 'access_reported_at'>) {
  return inspection.access_reported_at !== null;
}

export function meansVisitNotHeld(reason: string | null) {
  return reason !== null && CLOSED_VISIT_REASONS.has(reason);
}

export function needsWait(reason: NoAccessReason | null) {
  return reason !== null && !REASONS_WITHOUT_WAIT.has(reason);
}

export function timeText(value: string | Date) {
  const { hours, minutes } = bucharestTime(new Date(value));
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function visitInstant(startsAt: string, time: string) {
  return /^\d{2}:\d{2}$/u.test(time)
    ? bucharestInstant(bucharestDay(new Date(startsAt)), time)
    : null;
}

export function minutesLeftToWait(startsAt: string, arrivedAt: Date, now: Date) {
  const start = Math.max(new Date(startsAt).getTime(), arrivedAt.getTime());
  return Math.max(0, Math.ceil((start + ACCESS_WAIT_MS - now.getTime()) / MINUTE_MS));
}

export function isLateArrival(startsAt: string, arrivedAt: Date) {
  return arrivedAt.getTime() > new Date(startsAt).getTime() + ACCESS_WAIT_MS;
}

export function callsSinceArrival(calls: readonly string[], arrivedAt: Date) {
  const arrivedMinute = Math.floor(arrivedAt.getTime() / MINUTE_MS) * MINUTE_MS;
  return calls.filter((call) => new Date(call).getTime() >= arrivedMinute).length;
}

export function callsStillUnsent(unsent: readonly UnsentCall[], recorded: readonly string[]) {
  const matched = new Set<string>();
  return unsent.filter((call) => {
    if (!call.isUnsure) {
      return true;
    }
    const saved = recorded.find((time) => !call.known.includes(time) && !matched.has(time));
    if (saved === undefined) {
      return true;
    }
    matched.add(saved);
    return false;
  });
}

export function isFutureTime(value: Date, now: Date) {
  return value.getTime() > now.getTime() + MINUTE_MS;
}
