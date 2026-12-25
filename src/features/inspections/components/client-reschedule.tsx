import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { MyInspection } from '../inspection.types';
import { InspectionDatePicker } from './inspection-date-picker';

type ClientRescheduleProps = {
  appointment: MyInspection;
  startsAt: string | null;
  isTaken: boolean;
  isPending: boolean;
  isUnknown: boolean;
  alert: ReactNode;
  onPick: (startsAt: string | null) => void;
  onConfirm: () => void;
  onCheck: () => void;
  onBack: () => void;
};

export function ClientReschedule({
  appointment,
  startsAt,
  isTaken,
  isPending,
  isUnknown,
  alert,
  onPick,
  onConfirm,
  onCheck,
  onBack,
}: ClientRescheduleProps) {
  const { t } = useTranslation('inspections');

  return (
    <>
      <div className="flex flex-col gap-1">
        <strong className="text-h4">{t('appointments.reschedule.title')}</strong>
        <span className="text-small text-muted-foreground">
          {appointment.inspector_name
            ? t('appointments.reschedule.textAssigned', { name: appointment.inspector_name })
            : t('appointments.reschedule.text')}
        </span>
      </div>
      <fieldset disabled={isPending || isUnknown} className="flex min-w-0 flex-col gap-4.5">
        <InspectionDatePicker
          cityId={appointment.city_id}
          cityName={appointment.city_name}
          startsAt={startsAt}
          currentStartsAt={appointment.starts_at}
          isStartTaken={isTaken}
          onPick={onPick}
        />
      </fieldset>
      <p className="text-small text-muted-foreground">{t('appointments.reschedule.confirmNote')}</p>
      {alert}
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="ghost" disabled={isPending} onClick={onBack}>
          {t('appointments.reschedule.back')}
        </Button>
        {isUnknown ? (
          <Button type="button" loading={isPending} onClick={onCheck}>
            {t(isPending ? 'appointments.checking' : 'appointments.checkAgain')}
          </Button>
        ) : (
          <Button type="button" disabled={!startsAt} loading={isPending} onClick={onConfirm}>
            {t(isPending ? 'appointments.reschedule.pending' : 'appointments.reschedule.confirm')}
          </Button>
        )}
      </div>
    </>
  );
}

type RescheduleClosedProps = {
  tone: 'success' | 'warning';
  text: string;
  onBack: () => void;
};

export function RescheduleClosed({ tone, text, onBack }: RescheduleClosedProps) {
  const { t } = useTranslation('inspections');

  return (
    <>
      <Alert tone={tone}>
        <AlertDescription className="text-foreground">{text}</AlertDescription>
      </Alert>
      <Button type="button" variant="secondary" className="self-start" onClick={onBack}>
        {t('appointments.reschedule.back')}
      </Button>
    </>
  );
}
