import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useNow } from '@/hooks/use-now';
import { isAppError } from '@/lib/errors';
import { useSaveDecision, type DecisionResult } from '../../api/visit-decisions.queries';
import { CANCEL_REASON_MAX } from '../../booking.schemas';
import type { DecisionChoice, VisitDecision, VisitOutcome } from '../../inspection.types';
import {
  OUTCOME_TEXT,
  areLateTermsValid,
  correctionOptions,
  decisionOptions,
  decisionWarnings,
  isLateArrival,
  visitTimeAt,
  visitTimeText,
  type DecisionSubject,
} from '../../visit-decisions.utils';
import { RadioRows } from './radio-rows';
import { SettleProblemAlert } from './settle-problem';

const CLOCK_TICK_MS = 30_000;

type VisitDecisionFormProps = {
  inspectionId: string;
  subject: DecisionSubject;
  corrected?: VisitDecision;
  isAwaiting?: boolean;
  onSaved: (decision: VisitDecision | null) => void;
  onDecidedElsewhere: (decision: VisitDecision) => void;
  onChanged: () => void;
  onBack: () => void;
};

type LateTerms = { isAccepted: boolean; call: string; start: string };

function lateTermsOf(decision: VisitDecision | undefined): LateTerms {
  return decision?.late_call_at && decision.late_agreed_start
    ? {
        isAccepted: true,
        call: visitTimeText(decision.late_call_at),
        start: visitTimeText(decision.late_agreed_start),
      }
    : { isAccepted: false, call: '', start: '' };
}

export function VisitDecisionForm({
  inspectionId,
  subject,
  corrected,
  isAwaiting = false,
  onSaved,
  onDecidedElsewhere,
  onChanged,
  onBack,
}: VisitDecisionFormProps) {
  const { t } = useTranslation('inspections');
  const titleId = useId();
  const reasonId = useId();
  const reasonHintId = useId();
  const now = useNow(CLOCK_TICK_MS);
  const save = useSaveDecision();
  const [outcome, setOutcome] = useState<VisitOutcome | null>(corrected?.outcome ?? null);
  const [reason, setReason] = useState('');
  const [late, setLate] = useState(() => lateTermsOf(corrected));
  const [showsErrors, setShowsErrors] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [result, setResult] = useState<DecisionResult | null>(null);

  const { startsAt, mark } = subject;
  const isMarked = mark !== null && mark.access_reported_at !== null;
  const options = corrected
    ? correctionOptions(corrected, isAwaiting)
    : decisionOptions(startsAt, isMarked, now);
  const chosen = outcome !== null && options.includes(outcome) ? outcome : null;
  const asksLate =
    chosen === 'no_access_client' && isMarked && isLateArrival(startsAt, mark.arrived_at);
  const callAt = asksLate && late.isAccepted ? visitTimeAt(startsAt, late.call) : null;
  const agreedStart = asksLate && late.isAccepted ? visitTimeAt(startsAt, late.start) : null;
  const areTermsValid =
    !asksLate ||
    !late.isAccepted ||
    (callAt !== null &&
      agreedStart !== null &&
      areLateTermsValid(startsAt, callAt, agreedStart, now));
  const warnings = decisionWarnings(subject, chosen, areTermsValid ? agreedStart : null);
  const isSecondPossible =
    corrected !== undefined &&
    isAwaiting &&
    chosen === 'no_access_client' &&
    !corrected.is_counted &&
    !warnings.some((warning) => ['unmarked', 'unsafe', 'late', 'lateBeyond'].includes(warning));
  const isFinal =
    warnings.includes('final') || warnings.includes('finalIfCounted') || isSecondPossible;
  const isReasonMissing = corrected !== undefined && reason.trim() === '';
  const isUnknown = result?.kind === 'unknown';
  const isLocked = save.isPending || isUnknown;

  const send = async () => {
    if (chosen === null || save.isPending) {
      return;
    }
    const choice: DecisionChoice = {
      outcome: chosen,
      reason: reason.trim(),
      lateCallAt: callAt?.toISOString() ?? null,
      lateAgreedStart: agreedStart?.toISOString() ?? null,
    };
    const next = await save.mutateAsync({
      inspectionId,
      accessReportedAt: mark?.access_reported_at ?? null,
      corrected: corrected ?? null,
      choice,
      before: result?.kind === 'unknown' ? result.before : null,
    });
    setIsConfirming(false);
    switch (next.kind) {
      case 'saved':
        onSaved(next.decision);
        return;
      case 'decided':
        onDecidedElsewhere(next.decision);
        return;
      case 'changed':
        onChanged();
        return;
      case 'rejected':
        if (isAppError(next.error) && next.error.reason === 'access_report_changed') {
          setOutcome(null);
          setShowsErrors(false);
        }
        setResult(next);
        return;
      case 'notSent':
      case 'notSaved':
      case 'unknown':
        setResult(next);
        return;
    }
  };

  return (
    <form
      aria-labelledby={titleId}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (isUnknown) {
          void send();
          return;
        }
        setShowsErrors(true);
        if (chosen === null || isReasonMissing || !areTermsValid) {
          return;
        }
        if (isFinal) {
          setIsConfirming(true);
          return;
        }
        void send();
      }}
    >
      <h3 id={titleId} className="text-h4 font-bold">
        {t(corrected ? 'schedule.decision.correctTitle' : 'schedule.decision.title')}
      </h3>
      <RadioRows
        legend={t('schedule.decision.legend')}
        options={options.map((value) => ({
          value,
          label: t(`schedule.decision.outcome.${OUTCOME_TEXT[value]}`),
        }))}
        value={chosen}
        error={showsErrors && chosen === null ? t('schedule.decision.missing') : null}
        isDisabled={isLocked}
        onChange={setOutcome}
      />
      {asksLate ? (
        <LateTermsFields
          terms={late}
          error={showsErrors && !areTermsValid ? t('schedule.decision.late.invalid') : null}
          isDisabled={isLocked}
          onChange={setLate}
        />
      ) : null}
      {warnings.map((warning) => (
        <Alert key={warning} tone="warning">
          <AlertDescription className="text-foreground">
            {t(`schedule.decision.warning.${warning}`)}
          </AlertDescription>
        </Alert>
      ))}
      {isSecondPossible ? (
        <Alert tone="warning">
          <AlertDescription className="text-foreground">
            {t('schedule.decision.warning.finalIfSecond')}
          </AlertDescription>
        </Alert>
      ) : null}
      <Field data-invalid={showsErrors && isReasonMissing}>
        <FieldLabel htmlFor={reasonId}>
          {t(corrected ? 'schedule.decision.correctReason' : 'schedule.decision.reason')}
        </FieldLabel>
        {corrected?.reason ? (
          <FieldDescription className="wrap-anywhere whitespace-pre-line">
            {t('schedule.decision.previousReason', { reason: corrected.reason })}
          </FieldDescription>
        ) : null}
        <Textarea
          id={reasonId}
          value={reason}
          maxLength={CANCEL_REASON_MAX}
          readOnly={isLocked}
          aria-invalid={showsErrors && isReasonMissing}
          aria-describedby={reasonHintId}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
        <FieldDescription id={reasonHintId} className="text-caption tabular-nums">
          {t('schedule.decision.reasonHint', { count: reason.length, max: CANCEL_REASON_MAX })}
        </FieldDescription>
        {showsErrors && isReasonMissing ? (
          <FieldError>{t('schedule.decision.reasonMissing')}</FieldError>
        ) : null}
      </Field>
      {result === null || result.kind === 'saved' || result.kind === 'decided' ? null : (
        <SettleProblemAlert problem={result} />
      )}
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="ghost" disabled={save.isPending} onClick={onBack}>
          {t('schedule.cancel.back')}
        </Button>
        <Button type="submit" disabled={save.isPending} loading={save.isPending && !isConfirming}>
          {isUnknown
            ? t('schedule.settle.checkAgain')
            : t(corrected ? 'schedule.decision.correctSubmit' : 'schedule.decision.submit')}
        </Button>
      </div>
      <ConfirmDialog
        isOpen={isConfirming}
        onOpenChange={setIsConfirming}
        tone="destructive"
        title={t(
          chosen === 'client_declined'
            ? 'schedule.decision.confirm.declinedTitle'
            : 'schedule.decision.confirm.secondTitle',
        )}
        description={t(
          chosen === 'client_declined'
            ? 'schedule.decision.confirm.declinedText'
            : 'schedule.decision.confirm.secondText',
        )}
        confirmLabel={t(corrected ? 'schedule.decision.correctSubmit' : 'schedule.decision.submit')}
        isPending={save.isPending}
        onConfirm={() => void send()}
      />
    </form>
  );
}

type LateTermsFieldsProps = {
  terms: LateTerms;
  error: string | null;
  isDisabled: boolean;
  onChange: (terms: LateTerms) => void;
};

function LateTermsFields({ terms, error, isDisabled, onChange }: LateTermsFieldsProps) {
  const { t } = useTranslation('inspections');
  const checkId = useId();
  const callId = useId();
  const startId = useId();
  const errorId = useId();
  const timeField = (id: string, key: 'call' | 'start') => (
    <Field data-invalid={error !== null}>
      <FieldLabel htmlFor={id}>{t(`schedule.decision.late.${key}`)}</FieldLabel>
      <Input
        id={id}
        type="time"
        value={terms[key]}
        disabled={isDisabled}
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : errorId}
        className="tabular-nums"
        onChange={(event) => {
          onChange({ ...terms, [key]: event.target.value });
        }}
      />
    </Field>
  );

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border-subtle p-3">
      <div className="flex min-h-11 items-center gap-3">
        <Checkbox
          id={checkId}
          checked={terms.isAccepted}
          disabled={isDisabled}
          onCheckedChange={(checked) => {
            onChange({ ...terms, isAccepted: checked === true });
          }}
        />
        <label htmlFor={checkId} className="text-small font-semibold">
          {t('schedule.decision.late.accepted')}
        </label>
      </div>
      {terms.isAccepted ? (
        <div className="grid grid-cols-2 items-end gap-3">
          {timeField(callId, 'call')}
          {timeField(startId, 'start')}
          {error === null ? null : (
            <FieldError id={errorId} className="col-span-full">
              {error}
            </FieldError>
          )}
        </div>
      ) : null}
    </div>
  );
}
