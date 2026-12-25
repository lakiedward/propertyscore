import { useIsMutating, useMutation } from '@tanstack/react-query';
import type { DecisionChoice, MissedInspection, VisitDecision } from '../inspection.types';
import { isSaveUncertain } from '../inspection.utils';
import { isChosenDecision, isSameDecision } from '../visit-decisions.utils';
import { useInvalidateBookingChanges } from './inspections.queries';
import { getVisitState, listMissedInspections } from './missed-visits.api';
import {
  correctVisitDecision,
  dismissNoAccessReport,
  listVisitDecisions,
  recordClientCall,
  resolveVisit,
} from './visit-decisions.api';

const SETTLE_KEY = ['inspections', 'settle-visit'] as const;

export type SettleProblem =
  | { kind: 'notSent' }
  | { kind: 'notSaved' }
  | { kind: 'unknown' }
  | { kind: 'changed' }
  | { kind: 'rejected'; error: unknown };

export type DecisionResult =
  | Exclude<SettleProblem, { kind: 'unknown' }>
  | { kind: 'unknown'; before: readonly VisitDecision[] }
  | { kind: 'saved'; decision: VisitDecision | null }
  | { kind: 'decided'; decision: VisitDecision };

type SettleResult = SettleProblem | { kind: 'saved' };

type DecisionInput = {
  inspectionId: string;
  accessReportedAt: string | null;
  corrected: VisitDecision | null;
  choice: DecisionChoice;
  known: readonly VisitDecision[] | null;
  before: readonly VisitDecision[] | null;
};

type Attempt = { isSent: true } | { isSent: false; error: unknown };

const orNull = () => null;

async function attempt(send: () => Promise<void>): Promise<Attempt> {
  try {
    await send();
    return { isSent: true };
  } catch (error) {
    return { isSent: false, error };
  }
}

function refusalOf(sent: Attempt | null) {
  return sent !== null && !sent.isSent && !isSaveUncertain(sent.error) ? sent : null;
}

async function findNewDecision(
  { inspectionId, choice }: DecisionInput,
  before: readonly VisitDecision[],
  sent: Attempt | null,
): Promise<DecisionResult> {
  const refusal = refusalOf(sent);
  const after = await listVisitDecisions(inspectionId).catch(orNull);
  if (after === null) {
    return sent?.isSent
      ? { kind: 'saved', decision: null }
      : refusal
        ? { kind: 'rejected', error: refusal.error }
        : { kind: 'unknown', before };
  }
  const found = after.find((decision) => !before.some((known) => known.id === decision.id));
  if (found) {
    return isChosenDecision(found, choice)
      ? { kind: 'saved', decision: found }
      : { kind: 'decided', decision: found };
  }
  if (sent?.isSent) {
    return { kind: 'saved', decision: null };
  }
  const visit = await getVisitState(inspectionId).catch(orNull);
  if (visit === null) {
    return refusal ? { kind: 'rejected', error: refusal.error } : { kind: 'unknown', before };
  }
  if (visit.status !== 'scheduled' && visit.status !== 'inspector_assigned') {
    return { kind: 'changed' };
  }
  return refusal ? { kind: 'rejected', error: refusal.error } : { kind: 'notSaved' };
}

async function findCorrection(
  { inspectionId, choice }: DecisionInput,
  corrected: VisitDecision,
  before: readonly VisitDecision[],
  sent: Attempt | null,
): Promise<DecisionResult> {
  const refusal = refusalOf(sent);
  const after = await listVisitDecisions(inspectionId).catch(orNull);
  const found = after?.find((decision) => decision.id === corrected.id);
  if (sent?.isSent) {
    return { kind: 'saved', decision: found ?? null };
  }
  if (found && isChosenDecision(found, choice)) {
    return { kind: 'saved', decision: found };
  }
  if (refusal) {
    return { kind: 'rejected', error: refusal.error };
  }
  if (!found) {
    return { kind: 'unknown', before };
  }
  return isSameDecision(found, corrected)
    ? { kind: 'notSaved' }
    : { kind: 'decided', decision: found };
}

async function saveDecision(input: DecisionInput): Promise<DecisionResult> {
  const { inspectionId, accessReportedAt, corrected, choice, known } = input;
  const before = input.before ?? (await listVisitDecisions(inspectionId).catch(orNull));
  if (before === null) {
    return { kind: 'notSent' };
  }
  const isCheck = input.before !== null;
  if (corrected === null) {
    const newer = isCheck
      ? undefined
      : before.find((decision) => known?.every((item) => item.id !== decision.id));
    if (newer) {
      return { kind: 'decided', decision: newer };
    }
    return findNewDecision(
      input,
      before,
      isCheck ? null : await attempt(() => resolveVisit(inspectionId, accessReportedAt, choice)),
    );
  }
  const current = before.find((decision) => decision.id === corrected.id);
  if (!isCheck && !current) {
    return { kind: 'changed' };
  }
  if (!isCheck && current && !isSameDecision(current, corrected)) {
    return { kind: 'decided', decision: current };
  }
  return findCorrection(
    input,
    corrected,
    before,
    isCheck ? null : await attempt(() => correctVisitDecision(corrected.id, choice)),
  );
}

async function settle(
  send: (() => Promise<void>) | null,
  readOutcome: () => Promise<'saved' | 'changed' | 'notSaved'>,
): Promise<SettleResult> {
  const sent = send && (await attempt(send));
  if (sent?.isSent) {
    return { kind: 'saved' };
  }
  const outcome = await readOutcome().catch(orNull);
  if (outcome === 'saved' || outcome === 'changed') {
    return { kind: outcome };
  }
  const refusal = refusalOf(sent);
  if (refusal) {
    return { kind: 'rejected', error: refusal.error };
  }
  return { kind: outcome ?? 'unknown' };
}

type MarkedVisit = Pick<MissedInspection, 'id' | 'access_reported_at'>;

function markOf(visits: readonly MissedInspection[], inspectionId: string) {
  return visits.find((visit) => visit.id === inspectionId)?.access_reported_at ?? null;
}

async function readDismissal({ id, access_reported_at }: MarkedVisit) {
  const mark = markOf(await listMissedInspections(), id);
  if (mark !== null) {
    return mark === access_reported_at ? 'notSaved' : 'changed';
  }
  const { status } = await getVisitState(id);
  return status === 'scheduled' || status === 'inspector_assigned' ? 'saved' : 'changed';
}

async function dismissMark({
  visit,
  reason,
  isCheck,
}: {
  visit: MarkedVisit;
  reason: string;
  isCheck: boolean;
}): Promise<SettleResult> {
  if (isCheck) {
    return settle(null, () => readDismissal(visit));
  }
  const visits = await listMissedInspections().catch(orNull);
  if (visits === null) {
    return { kind: 'notSent' };
  }
  if (markOf(visits, visit.id) !== visit.access_reported_at) {
    return { kind: 'changed' };
  }
  return settle(
    () => dismissNoAccessReport(visit.id, reason),
    () => readDismissal(visit),
  );
}

function saveClientCall({
  inspectionId,
  decisionId,
  isCheck,
}: {
  inspectionId: string;
  decisionId: string;
  isCheck: boolean;
}): Promise<SettleResult> {
  return settle(isCheck ? null : () => recordClientCall(decisionId), async () => {
    const decisions = await listVisitDecisions(inspectionId);
    return decisions.some((item) => item.id === decisionId && item.informed_at !== null)
      ? 'saved'
      : 'notSaved';
  });
}

export function useIsSettlingVisit() {
  return useIsMutating({ mutationKey: SETTLE_KEY }) > 0;
}

function useSettlingMutation<Input, Result>(mutationFn: (input: Input) => Promise<Result>) {
  const invalidate = useInvalidateBookingChanges();
  return useMutation({
    mutationKey: SETTLE_KEY,
    mutationFn,
    networkMode: 'always',
    meta: { silent: true },
    onSettled: () => {
      void invalidate();
    },
  });
}

export function useSaveDecision() {
  return useSettlingMutation(saveDecision);
}

export function useDismissMark() {
  return useSettlingMutation(dismissMark);
}

export function useRecordClientCall() {
  return useSettlingMutation(saveClientCall);
}
