import type { VisitOutcome } from './field-inspection.types';

const REASONS = {
  cancelled_by_client: 'client',
  closed_by_office: 'administrator',
  consent_refused: 'refused',
} as const;

export function goneReason(outcome: VisitOutcome | null | undefined) {
  return outcome && outcome in REASONS ? REASONS[outcome as keyof typeof REASONS] : null;
}
