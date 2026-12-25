import { bucharestDay, bucharestInstant, bucharestTime } from '@/lib/bucharest-time';
import type {
  AwaitingInspection,
  DecisionChoice,
  MissedInspection,
  VisitDecision,
  VisitMark,
  VisitOutcome,
} from './inspection.types';

const MINUTE_MS = 60_000;

const ACCESS_WAIT_MS = 15 * MINUTE_MS;

export const OUTCOME_TEXT = {
  no_access_client: 'clientNoAccess',
  no_access_other: 'otherNoAccess',
  we_missed: 'weMissed',
  we_cannot_come: 'weCannotCome',
  client_declined: 'clientDeclined',
} as const satisfies Record<VisitOutcome, string>;

export type AwaitingState = 'toInform' | 'overdue' | 'running';

export type DecisionWarning =
  | 'final'
  | 'finalIfCounted'
  | 'unmarked'
  | 'unsafe'
  | 'late'
  | 'lateBeyond'
  | 'toldBefore'
  | 'toldAfter'
  | 'toldByOther'
  | 'entryRefused'
  | 'wrongContact';

export type DecisionSubject = {
  startsAt: string;
  mark: VisitMark | null;
  previousNoAccessAt: string | null;
};

const AWAITING_ORDER: Record<AwaitingState, number> = { toInform: 0, overdue: 1, running: 2 };

export function awaitingState(visit: AwaitingInspection): AwaitingState {
  return visit.informed_at === null ? 'toInform' : visit.is_overdue ? 'overdue' : 'running';
}

export function orderAwaiting(visits: readonly AwaitingInspection[]) {
  return visits.toSorted(
    (a, b) =>
      AWAITING_ORDER[awaitingState(a)] - AWAITING_ORDER[awaitingState(b)] ||
      Date.parse(a.choose_by ?? a.decided_at) - Date.parse(b.choose_by ?? b.decided_at),
  );
}

export function orderMissed(visits: readonly MissedInspection[]) {
  return visits.toSorted(
    (a, b) => Number(b.access_reported_at !== null) - Number(a.access_reported_at !== null),
  );
}

export function visitTimeText(value: string) {
  const { hours, minutes } = bucharestTime(new Date(value));
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function visitTimeAt(startsAt: string, time: string) {
  return /^\d{2}:\d{2}$/u.test(time)
    ? bucharestInstant(bucharestDay(new Date(startsAt)), time)
    : null;
}

export function areLateTermsValid(startsAt: string, call: Date, agreed: Date, now: Date) {
  return call <= now && call <= agreed && agreed > new Date(startsAt);
}

function sameInstant(a: string | null, b: string | null) {
  return a === null || b === null ? a === b : Date.parse(a) === Date.parse(b);
}

export function isChosenDecision(decision: VisitDecision, choice: DecisionChoice) {
  return (
    decision.outcome === choice.outcome &&
    (decision.reason ?? '') === choice.reason &&
    sameInstant(decision.late_call_at, choice.lateCallAt) &&
    sameInstant(decision.late_agreed_start, choice.lateAgreedStart)
  );
}

export function isSameDecision(a: VisitDecision, b: VisitDecision) {
  return (
    a.is_counted === b.is_counted &&
    isChosenDecision(a, {
      outcome: b.outcome,
      reason: b.reason ?? '',
      lateCallAt: b.late_call_at,
      lateAgreedStart: b.late_agreed_start,
    })
  );
}

export function decisionVersion({ startsAt, mark }: DecisionSubject, corrected?: VisitDecision) {
  return JSON.stringify(
    corrected
      ? [
          corrected.id,
          corrected.outcome,
          corrected.is_counted,
          corrected.reason,
          corrected.late_call_at,
          corrected.late_agreed_start,
        ]
      : [startsAt, mark?.access_reported_at ?? null],
  );
}

export function isLateArrival(startsAt: string, arrivedAt: string | null) {
  return arrivedAt !== null && Date.parse(arrivedAt) > Date.parse(startsAt) + ACCESS_WAIT_MS;
}

export function decisionOptions(
  startsAt: string,
  isMarked: boolean,
  now: Date,
): readonly VisitOutcome[] {
  if (new Date(startsAt) <= now) {
    return ['no_access_client', 'no_access_other', 'we_missed', 'client_declined'];
  }
  return isMarked
    ? ['no_access_client', 'no_access_other', 'we_missed', 'we_cannot_come', 'client_declined']
    : ['we_cannot_come'];
}

export function correctionOptions(
  decision: VisitDecision,
  isAwaiting: boolean,
): readonly VisitOutcome[] {
  const wasEarly = Date.parse(decision.decided_at) < Date.parse(decision.visit_starts_at);
  return [
    ...(!wasEarly || decision.access_reported_at !== null
      ? (['no_access_client', 'no_access_other', 'we_missed'] as const)
      : []),
    ...(wasEarly ? (['we_cannot_come'] as const) : []),
    ...(isAwaiting ? (['client_declined'] as const) : []),
  ];
}

function whyNotCounted(
  { startsAt, mark }: DecisionSubject,
  agreedStart: Date | null,
): DecisionWarning | null {
  if (mark?.access_reported_at == null) {
    return 'unmarked';
  }
  if (mark.access_reason === 'unsafe') {
    return 'unsafe';
  }
  if (!isLateArrival(startsAt, mark.arrived_at)) {
    return null;
  }
  if (agreedStart === null) {
    return 'late';
  }
  return isLateArrival(agreedStart.toISOString(), mark.arrived_at) ? 'lateBeyond' : null;
}

export function decisionWarnings(
  subject: DecisionSubject,
  outcome: VisitOutcome | null,
  agreedStart: Date | null,
): readonly DecisionWarning[] {
  const { startsAt, mark, previousNoAccessAt } = subject;
  const warnings: DecisionWarning[] = [];
  if (mark?.access_reason === 'told_cancelled' && mark.told_by !== 'client') {
    warnings.push('toldByOther');
  }
  if (outcome === 'client_declined') {
    warnings.push('final');
  }
  if (outcome !== 'no_access_client') {
    return warnings;
  }
  const obstacle = whyNotCounted(subject, agreedStart);
  if (obstacle) {
    warnings.push(obstacle);
  }
  if (mark?.access_reason === 'wrong_address' || mark?.access_reason === 'wrong_phone') {
    warnings.push('wrongContact');
  }
  if (mark?.access_reason === 'entry_refused') {
    warnings.push('entryRefused');
  }
  if (mark?.access_reason === 'told_cancelled' && mark.told_by === 'client') {
    warnings.push(
      mark.access_reported_at !== null && Date.parse(mark.access_reported_at) < Date.parse(startsAt)
        ? 'toldBefore'
        : 'toldAfter',
    );
  }
  if (!obstacle && previousNoAccessAt !== null) {
    warnings.push('finalIfCounted');
  }
  return warnings;
}
