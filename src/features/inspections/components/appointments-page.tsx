import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { cva } from 'class-variance-authority';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/layout/empty-state';
import { PanelPageHeader } from '@/components/layout/panel-page-header';
import { HOME_SECTION } from '@/components/layout/site-navigation';
import { Button } from '@/components/ui/button';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatBucharestDate, formatPrice } from '@/i18n/format';
import { inspectionQueries } from '../api/inspections.queries';
import { unconfirmedChangesQuery, type UnconfirmedChange } from '../api/my-inspection.queries';
import type { MyInspection } from '../inspection.types';
import { useBookingText } from '../hooks/use-booking-text';
import { useClockPast } from '../hooks/use-clock-past';
import { appointmentOptions, sortAppointments } from '../inspection.utils';
import { AppointmentDrawer } from './appointment-drawer';
import { InspectionStatusPill } from './inspection-status-pill';

const route = getRouteApi('/_authenticated/account/appointments');

const bandVariants = cva('flex flex-col items-center justify-center px-1.5 py-3 tabular-nums', {
  variants: {
    status: {
      scheduled: 'bg-step-leaf-surface text-step-leaf-ink',
      inspector_assigned: 'bg-primary text-primary-foreground',
      in_progress: 'bg-primary text-cta',
      completed: 'bg-surface-alt text-foreground',
      book_ready: 'bg-cta text-cta-foreground',
      cancelled: 'bg-surface-alt text-muted-foreground',
    },
  },
});

const UNCONFIRMED_READ_MS = 5_000;

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

export function AppointmentsPage() {
  const { t } = useTranslation('inspections');
  const { user } = route.useRouteContext();
  const { sheet, mode } = route.useSearch();
  const navigate = route.useNavigate();
  const queryClient = useQueryClient();
  const { data: unconfirmed } = useQuery(unconfirmedChangesQuery());
  const { data, dataUpdatedAt } = useSuspenseQuery({
    ...inspectionQueries.mine(user.id),
    refetchInterval: ({ state }) =>
      Object.values(unconfirmed).some((change) => change && change.since >= state.dataUpdatedAt)
        ? UNCONFIRMED_READ_MS
        : false,
  });
  const unconfirmedChange = (inspectionId: string) => {
    const change = unconfirmed[inspectionId];
    return change && change.since >= dataUpdatedAt ? change : null;
  };
  const clock = useClockPast(
    data.flatMap((row) => [row.starts_at, ...(row.reschedule_until ? [row.reschedule_until] : [])]),
    () => {
      void queryClient.invalidateQueries({ queryKey: inspectionQueries.mine(user.id).queryKey });
    },
  );
  const now = new Date(Math.max(clock, dataUpdatedAt));
  const appointments = sortAppointments(data, now);
  const selected = appointments.find((appointment) => appointment.id === sheet);
  const price = formatPrice(SERVICE_PRICES.physical.amount, SERVICE_PRICES.physical.currency);

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        description={t('appointments.description')}
        actions={
          appointments.length > 0 ? (
            <Button asChild variant="cta" size="md">
              <Link to="/inspection">
                {t('appointments.new')}
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-meta tabular-nums">
                  {price}
                </span>
              </Link>
            </Button>
          ) : undefined
        }
      />
      {appointments.length === 0 ? (
        <EmptyState
          title={t('appointments.empty.title')}
          description={t('appointments.empty.text')}
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button asChild variant="cta" size="md">
                <Link to="/inspection">
                  {t('appointments.empty.book')}
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-meta tabular-nums">
                    {price}
                  </span>
                </Link>
              </Button>
              <Button asChild variant="secondary" size="md">
                <Link to="/" hash={HOME_SECTION.smartCheck}>
                  {t('appointments.empty.check')}
                </Link>
              </Button>
            </div>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {appointments.map((appointment) => (
            <li key={appointment.id}>
              <AppointmentRow
                appointment={appointment}
                unconfirmed={unconfirmedChange(appointment.id)}
                onOpen={() => {
                  void navigate({ search: { sheet: appointment.id } });
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {selected ? (
        <AppointmentDrawer
          key={selected.id}
          userId={user.id}
          appointment={selected}
          unconfirmed={unconfirmedChange(selected.id)}
          options={appointmentOptions(selected, now, dataUpdatedAt)}
          mode={mode}
          onModeChange={(nextMode) => {
            void navigate({
              search: { sheet: selected.id, mode: nextMode === 'details' ? undefined : nextMode },
              replace: true,
              resetScroll: false,
            });
          }}
          onClose={() => {
            void navigate({ search: {} });
          }}
        />
      ) : null}
    </div>
  );
}

type AppointmentRowProps = {
  appointment: MyInspection;
  unconfirmed: UnconfirmedChange | null;
  onOpen: () => void;
};

function AppointmentRow({ appointment, unconfirmed, onOpen }: AppointmentRowProps) {
  const { t } = useTranslation('inspections');
  const text = useBookingText();
  const startsAt = new Date(appointment.starts_at);

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onOpen}
      className="grid w-full grid-cols-[64px_minmax(0,1fr)] overflow-hidden rounded-lg border border-card bg-card text-left text-foreground shadow-card-soft outline-none hover:border-border-strong hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 data-[cancelled=true]:opacity-75 sm:grid-cols-[84px_minmax(0,1fr)]"
      data-cancelled={appointment.status === 'cancelled'}
    >
      <span className={bandVariants({ status: appointment.status })}>
        <strong className="text-h3 leading-none tracking-normal">
          {formatBucharestDate(startsAt, { day: 'numeric' })}
        </strong>
        <span className="text-meta font-bold uppercase">
          {formatBucharestDate(startsAt, { month: 'short' })}
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-1 px-4 py-3.5">
        <span className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-eyebrow">
            {t('appointments.rowEyebrow', { time: formatBucharestDate(startsAt, TIME) })}
          </span>
          <InspectionStatusPill status={appointment.status} audience="client" />
        </span>
        <strong className="text-body leading-[1.35]">
          {text.addressLine(appointment.address_text, appointment.city_name)}
        </strong>
        {unconfirmed ? (
          <span className="text-small font-semibold text-warning">
            {t(unconfirmed.isCancel ? 'appointments.unsure.cancel' : 'appointments.unsure.move')}
          </span>
        ) : (
          <span className="text-small text-muted-foreground">
            {appointment.status === 'cancelled'
              ? t('appointments.cancelledOn', {
                  date: formatBucharestDate(appointment.cancelled_at ?? appointment.starts_at),
                })
              : appointment.inspector_name
                ? t('appointments.inspector', { name: appointment.inspector_name })
                : t('appointments.inspectorPending')}
          </span>
        )}
      </span>
    </button>
  );
}
