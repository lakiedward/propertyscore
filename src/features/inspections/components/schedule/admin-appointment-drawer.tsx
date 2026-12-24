import { CalendarClockIcon, UserMinusIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SearchSelect } from '@/components/forms/search-select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useErrorMessage } from '@/i18n/error-message';
import { formatDate, formatPrice, toCurrency } from '@/i18n/format';
import {
  useAssignInspector,
  useIsResolvingMissed,
  useUnassignInspector,
} from '../../api/inspections.queries';
import { useBookingText } from '../../hooks/use-booking-text';
import { useFreeInspectors } from '../../hooks/use-free-inspectors';
import type { AdminInspection, AppointmentMode } from '../../inspection.types';
import { AppointmentSheet } from '../appointment-sheet';
import { InspectionHistory } from '../inspection-history';
import { InspectionStatusPill } from '../inspection-status-pill';
import { RescheduleSection } from '../reschedule-section';
import { CancelVisitDialog } from './cancel-visit-dialog';
import { inspectorOption } from './inspector-option';
import { MissedVisitForm } from './missed-visit-form';

type RowKey = 'date' | 'address' | 'client' | 'opener' | 'notes' | 'payment';

type AdminAppointmentDrawerProps = {
  inspection: AdminInspection;
  mode: AppointmentMode | undefined;
  onModeChange: (mode: AppointmentMode | undefined) => void;
  onClose: () => void;
};

export function AdminAppointmentDrawer({
  inspection,
  mode,
  onModeChange,
  onClose,
}: AdminAppointmentDrawerProps) {
  const { t } = useTranslation('inspections');
  const isResolving = useIsResolvingMissed();
  const isOpenForChanges =
    inspection.status === 'scheduled' || inspection.status === 'inspector_assigned';
  const [now] = useState(() => Date.now());
  const isPastStart = isOpenForChanges && Date.parse(inspection.starts_at) <= now;

  return (
    <AppointmentSheet
      title={t('appointments.drawer.title', {
        date: formatDate(inspection.starts_at, { day: 'numeric', month: 'short' }),
      })}
      description={t('schedule.drawer.description')}
      onClose={() => {
        if (!isResolving) {
          onClose();
        }
      }}
      className="data-[side=right]:sm:w-full data-[side=right]:sm:max-w-160"
    >
      {mode === 'missed' && isPastStart ? (
        <MissedVisitForm
          visit={inspection}
          onDone={() => {
            onModeChange(undefined);
          }}
        />
      ) : mode === 'reschedule' && isOpenForChanges && !isPastStart ? (
        <RescheduleSection
          inspectionId={inspection.id}
          cityId={inspection.city_id}
          cityName={inspection.city_name}
          inspectorName={inspection.inspector_name}
          asAdmin
          onDone={() => {
            onModeChange(undefined);
          }}
        />
      ) : (
        <Details
          inspection={inspection}
          isOpenForChanges={isOpenForChanges}
          isPastStart={isPastStart}
          isPastEnd={Date.parse(inspection.ends_at) <= now}
          onMissed={() => {
            onModeChange('missed');
          }}
          onReschedule={() => {
            onModeChange('reschedule');
          }}
          onCancelled={onClose}
        />
      )}
    </AppointmentSheet>
  );
}

type DetailsProps = {
  inspection: AdminInspection;
  isOpenForChanges: boolean;
  isPastStart: boolean;
  isPastEnd: boolean;
  onMissed: () => void;
  onReschedule: () => void;
  onCancelled: () => void;
};

function Details({
  inspection,
  isOpenForChanges,
  isPastStart,
  isPastEnd,
  onMissed,
  onReschedule,
  onCancelled,
}: DetailsProps) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();
  const bookingTitleId = useId();
  const notes = text.accessNotes(inspection.access_tags, inspection.access_notes);
  const facts = text.factLine({
    propertyType: inspection.property_type,
    areaM2: inspection.area_m2,
    floor: inspection.floor,
    buildingFloors: inspection.building_floors,
  });
  const rows: { key: RowKey; value: string; sub?: string }[] = [
    { key: 'date', value: text.date(inspection.starts_at) },
    {
      key: 'address',
      value: text.addressLine(inspection.address_text, inspection.city_name),
      sub: facts,
    },
    {
      key: 'client',
      value: inspection.client_name ?? '',
      sub: inspection.client_phone ?? undefined,
    },
    {
      key: 'opener',
      value: inspection.access_name ?? '',
      sub: inspection.access_phone ?? undefined,
    },
    { key: 'notes', value: notes },
    {
      key: 'payment',
      value: t(`schedule.payment.${inspection.payment_status}`, {
        price: formatPrice(inspection.price, toCurrency(inspection.currency)),
      }),
    },
  ];

  return (
    <>
      <div className="flex items-center justify-between gap-2.5">
        <span className="font-mono text-small text-muted-foreground">
          {t('appointments.number', { number: inspection.number })}
        </span>
        <InspectionStatusPill status={inspection.status} audience="client" />
      </div>
      <dl className="flex flex-col">
        {rows
          .filter((row) => row.value !== '')
          .map((row) => (
            <div
              key={row.key}
              className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 border-t border-border-subtle py-2.5 text-small"
            >
              <dt className="text-muted-foreground">{t(`schedule.drawer.rows.${row.key}`)}</dt>
              <dd className="flex flex-col gap-0.5">
                <strong className="first-letter:uppercase">{row.value}</strong>
                {row.sub ? <span className="text-muted-foreground">{row.sub}</span> : null}
              </dd>
            </div>
          ))}
      </dl>
      {isOpenForChanges && !isPastEnd ? (
        <AssignInspector key={inspection.inspector_id} inspection={inspection} />
      ) : null}
      {isOpenForChanges || inspection.status === 'in_progress' ? (
        <section
          aria-labelledby={bookingTitleId}
          className="flex flex-col gap-3 rounded-lg border border-card bg-card p-4 shadow-card-soft"
        >
          <h3 id={bookingTitleId} className="text-body-sm font-bold">
            {isPastStart ? t('schedule.missed.sectionTitle') : t('schedule.drawer.booking')}
          </h3>
          {isPastStart ? (
            <>
              <p className="text-small text-muted-foreground">
                {isPastEnd ? t('schedule.missed.ended') : t('schedule.missed.running')}
              </p>
              <Button
                type="button"
                variant="outline"
                size="md"
                className="touch-target max-sm:h-control"
                onClick={onMissed}
              >
                <CalendarClockIcon aria-hidden />
                {t('schedule.missed.open')}
              </Button>
            </>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {isOpenForChanges ? (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  className="touch-target max-sm:h-control"
                  onClick={onReschedule}
                >
                  <CalendarClockIcon aria-hidden />
                  {t('appointments.reschedule.open')}
                </Button>
              ) : null}
              <CancelVisitDialog inspection={inspection} onCancelled={onCancelled} />
            </div>
          )}
        </section>
      ) : null}
      <InspectionHistory inspectionId={inspection.id} asAdmin />
    </>
  );
}

type AssignInspectorProps = {
  inspection: AdminInspection;
};

function AssignInspector({ inspection }: AssignInspectorProps) {
  const { t } = useTranslation('inspections');
  const errorMessage = useErrorMessage();
  const selectId = useId();
  const titleId = useId();
  const inspectors = useFreeInspectors(inspection);
  const assign = useAssignInspector();
  const unassign = useUnassignInspector();
  const [inspectorId, setInspectorId] = useState(inspection.inspector_id ?? '');
  const isChange = inspection.inspector_id !== null;

  const handleAssign = async () => {
    try {
      await assign.mutateAsync({ inspectionId: inspection.id, inspectorId });
      toast.success(t('schedule.drawer.assignedToast'));
    } catch {
      return;
    }
  };

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-lg border border-card bg-card p-4 shadow-card-soft"
    >
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 id={titleId} className="text-body-sm font-bold">
          <label htmlFor={selectId}>{t('schedule.drawer.inspector')}</label>
        </h3>
        {isChange ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="touch-target text-muted-foreground"
            disabled={unassign.isPending}
            onClick={() => {
              unassign.mutate(inspection.id, {
                onSuccess: () => {
                  setInspectorId('');
                },
              });
            }}
          >
            <UserMinusIcon aria-hidden />
            {t('schedule.drawer.unassign')}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <SearchSelect
          id={selectId}
          value={inspectorId === '' ? null : inspectorId}
          options={inspectors.free.map((inspector) =>
            inspectorOption(inspector, inspector.city_name),
          )}
          onChange={setInspectorId}
          placeholder={t('schedule.drawer.choose')}
          searchPlaceholder={t('schedule.availability.search')}
          emptyText={
            inspectors.free.length === 0 && !inspectors.isLoading
              ? t('schedule.drawer.noFree')
              : t('schedule.availability.noMatch')
          }
          className="sm:flex-1"
        />
        <Button
          type="button"
          size="md"
          className="touch-target max-sm:h-control sm:min-w-28"
          disabled={
            inspectorId === '' || inspectorId === inspection.inspector_id || assign.isPending
          }
          onClick={() => void handleAssign()}
        >
          {isChange ? t('schedule.drawer.change') : t('schedule.drawer.assign')}
        </Button>
      </div>
      <p className="text-caption text-muted-foreground">{t('schedule.drawer.freeOnly')}</p>
      {assign.isError ? (
        <Alert tone="error">
          <AlertDescription>{errorMessage(assign.error)}</AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}
