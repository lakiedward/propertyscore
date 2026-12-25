import { useIsMutating } from '@tanstack/react-query';
import { DoorClosedLockedIcon, MapPinCheckIcon, PhoneOutgoingIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useErrorMessage } from '@/i18n/error-message';
import { formatBucharestDate } from '@/i18n/format';
import { bucharestDay, canStartAt, startWindowOpensAt } from '@/lib/bucharest-time';
import { startInspectionKey } from '../api/field-inspection.queries';
import {
  useRecordArrival,
  useRecordCall,
  useReportNoAccess,
  type ReportInput,
} from '../api/no-access.queries';
import { refuseConsentKey } from '../api/refuse-consent.queries';
import type { WorkspaceInspection } from '../field-inspection.types';
import { useNow } from '../hooks/use-now';
import { MAX_RECORDED_CALLS, type DoorRecords, type NoAccessForm } from '../no-access.types';
import { callsStillUnsent, isMarkedWithoutAccess, timeText } from '../no-access.utils';
import { NoAccessDialog } from './no-access-dialog';
import { RefuseConsent } from './refuse-consent';

const CLOCK_TICK_MS = 5_000;

const MOMENT = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
} as const;

const EMPTY_FORM: NoAccessForm = { reason: null, toldBy: null, arrivalTime: null, note: '' };

const NO_RECORDS: DoorRecords = { arrivedAt: null, calls: [] };

type Failure = { kind: 'notSent' } | { kind: 'unknown' } | { kind: 'rejected'; error: unknown };

type CannotStartProps = {
  inspection: WorkspaceInspection;
  isGone: boolean;
};

export function CannotStart({ inspection, isGone }: CannotStartProps) {
  const { t } = useTranslation('fieldInspection');
  const errorMessage = useErrorMessage();
  const titleId = useId();
  const [form, setForm] = useState(EMPTY_FORM);
  const [records, setRecords] = useState(NO_RECORDS);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [clockLagMs, setClockLagMs] = useState(0);
  const [seen, setSeen] = useState(inspection);
  const [move, setMove] = useState<{ startsAt: string; hadRecords: boolean } | null>(null);
  const phoneNow = useNow(CLOCK_TICK_MS);
  const now = new Date(phoneNow.getTime() + clockLagMs);
  const arrival = useRecordArrival(inspection);
  const call = useRecordCall(inspection);
  const report = useReportNoAccess(inspection);
  const isSigning = useIsMutating({ mutationKey: startInspectionKey(inspection.id) }) > 0;
  const isRefusing = useIsMutating({ mutationKey: refuseConsentKey(inspection.id) }) > 0;

  if (seen !== inspection) {
    setSeen(inspection);
    if (seen.access_reported_at !== inspection.access_reported_at) {
      setFailure(null);
      setIsOpen(false);
    }
    if (seen.starts_at !== inspection.starts_at) {
      setMove({
        startsAt: inspection.starts_at,
        hadRecords:
          seen.arrived_at !== null ||
          (seen.call_times ?? []).length > 0 ||
          records.arrivedAt !== null ||
          records.calls.length > 0 ||
          form.reason !== null,
      });
      setRecords(NO_RECORDS);
      setForm({ ...form, arrivalTime: null });
      setFailure(null);
      setIsOpen(false);
    }
  }

  const isPossible = canStartAt(inspection.starts_at, now);
  const isPastDay = bucharestDay(now) > bucharestDay(new Date(inspection.starts_at));
  const recordedCalls = inspection.call_times ?? [];
  const unsentCalls = callsStillUnsent(records.calls, recordedCalls);
  const calls = [...recordedCalls, ...unsentCalls.map((item) => item.at)].toSorted(
    (a, b) => Date.parse(a) - Date.parse(b),
  );
  const arrivedAt = inspection.arrived_at ?? records.arrivedAt;
  const isArrivalUnsent = inspection.arrived_at === null && records.arrivedAt !== null;
  const isBusy = arrival.isPending || call.isPending || report.isPending || isSigning || isRefusing;
  const hasDraft =
    form.reason !== null || form.note !== '' || isArrivalUnsent || unsentCalls.length > 0;
  const failureText =
    failure === null
      ? null
      : failure.kind === 'rejected'
        ? errorMessage(failure.error)
        : t(`noAccess.${failure.kind}`);

  if (isGone ? form.note === '' : isMarkedWithoutAccess(inspection)) {
    return null;
  }

  const handleArrival = async () => {
    const outcome = await arrival.mutateAsync();
    if (outcome.kind === 'saved') {
      setClockLagMs(Math.max(0, Date.parse(outcome.recordedAt) - Date.now()));
    } else if (outcome.kind === 'unsent') {
      setRecords((current) => ({ ...current, arrivedAt: outcome.at }));
    } else if (outcome.kind === 'started') {
      toast.error(t('refuse.started'));
    } else if (outcome.kind === 'rejected') {
      toast.error(errorMessage(outcome.error));
    }
  };

  const handleCall = async () => {
    const outcome = await call.mutateAsync(records.calls);
    if (outcome.kind === 'saved' || outcome.kind === 'unsent') {
      setRecords((current) => ({ ...current, calls: outcome.unsent }));
    } else if (outcome.kind === 'started') {
      toast.error(t('refuse.started'));
    } else if (outcome.kind === 'rejected') {
      toast.error(errorMessage(outcome.error));
    }
  };

  const handleReport = async (input: Omit<ReportInput, 'records' | 'wasUnknown'>) => {
    if (isBusy) {
      return;
    }
    const wasUnknown = failure?.kind === 'unknown';
    const outcome = await report.mutateAsync({ ...input, records, wasUnknown });
    switch (outcome.kind) {
      case 'reported':
        setIsOpen(false);
        setFailure(null);
        setForm(EMPTY_FORM);
        setRecords(NO_RECORDS);
        return;
      case 'started':
        toast.error(t('refuse.started'));
        setIsOpen(false);
        return;
      case 'notSent':
      case 'unknown':
      case 'rejected':
        setFailure(outcome);
        return;
      case 'moved':
      case 'unavailable':
        setIsOpen(false);
        return;
    }
  };

  if (isGone || isPastDay) {
    return (
      <section aria-labelledby={titleId} className={SECTION_CLASS}>
        {isGone ? null : (
          <>
            <h3 id={titleId} className="text-base font-bold">
              {t('refuse.title')}
            </h3>
            {hasDraft ? <p className="text-small font-semibold">{t('noAccess.dayOver')}</p> : null}
          </>
        )}
        {form.note === '' ? null : <KeptNote note={form.note} />}
        {isGone ? null : <RefuseConsent inspection={inspection} now={now} />}
      </section>
    );
  }

  return (
    <section aria-labelledby={titleId} className={SECTION_CLASS}>
      <h3 id={titleId} className="text-base font-bold">
        {t('refuse.title')}
      </h3>
      {move === null ? null : (
        <Alert tone="warning">
          <AlertDescription className="text-foreground">
            {t(move.hadRecords ? 'noAccess.moved' : 'refuse.moved', {
              date: formatBucharestDate(move.startsAt, MOMENT),
            })}
          </AlertDescription>
        </Alert>
      )}
      {isPossible ? (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:flex">
            {arrivedAt === null ? (
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                aria-busy={arrival.isPending}
                onClick={() => {
                  void handleArrival();
                }}
              >
                <MapPinCheckIcon aria-hidden />
                {t('noAccess.arrived')}
              </Button>
            ) : null}
            {calls.length < MAX_RECORDED_CALLS ? (
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                aria-busy={call.isPending}
                className="max-sm:only:col-span-2"
                onClick={() => {
                  void handleCall();
                }}
              >
                <PhoneOutgoingIcon aria-hidden />
                {t('noAccess.called')}
              </Button>
            ) : null}
          </div>
          <div role="status" className="flex flex-col gap-1 text-small tabular-nums empty:hidden">
            {arrivedAt === null ? null : (
              <p>
                {t('noAccess.arrivedAt', { time: timeText(arrivedAt) })}
                {isArrivalUnsent ? <Unsent /> : null}
              </p>
            )}
            {calls.length === 0 ? null : (
              <p>
                {t('noAccess.calledAt', { times: calls.map(timeText).join(', ') })}
                {unsentCalls.length > 0 ? <Unsent /> : null}
              </p>
            )}
          </div>
          {isArrivalUnsent || unsentCalls.length > 0 ? (
            <p className="text-small font-semibold">{t('noAccess.unsentHint')}</p>
          ) : null}
          <p className="text-caption text-muted-foreground">{t('noAccess.evidence')}</p>
        </>
      ) : (
        <p className="text-small text-muted-foreground">
          {t('noAccess.opensAt', {
            date: formatBucharestDate(startWindowOpensAt(inspection.starts_at), MOMENT),
          })}
        </p>
      )}
      {failureText !== null && !isOpen ? (
        <p role="alert" className="text-small font-semibold text-destructive">
          {failureText}
        </p>
      ) : null}
      <NoAccessDialog
        inspection={inspection}
        now={now}
        isOpen={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (failure?.kind === 'rejected') {
            setFailure(null);
          }
        }}
        trigger={
          <Button
            type="button"
            variant="outlineDestructive"
            className="w-full self-start sm:w-auto"
            disabled={!isPossible || isBusy}
          >
            <DoorClosedLockedIcon aria-hidden />
            {t('noAccess.open')}
          </Button>
        }
        form={form}
        onFormChange={setForm}
        arrivedAt={arrivedAt}
        calls={calls}
        failure={failureText}
        isUnknown={failure?.kind === 'unknown'}
        isPending={report.isPending}
        onSubmit={(submission) => {
          void handleReport(submission);
        }}
      />
      <RefuseConsent inspection={inspection} now={now} />
    </section>
  );
}

const SECTION_CLASS = 'mt-4 flex flex-col gap-2.5 border-t border-border-subtle pt-4 empty:hidden';

function Unsent() {
  const { t } = useTranslation('fieldInspection');
  return <span className="font-semibold text-warning"> · {t('noAccess.unsent')}</span>;
}

function KeptNote({ note }: { note: string }) {
  const { t } = useTranslation('fieldInspection');
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{t('noAccess.keptNote')}</FieldLabel>
      <Textarea id={id} value={note} readOnly />
    </Field>
  );
}
