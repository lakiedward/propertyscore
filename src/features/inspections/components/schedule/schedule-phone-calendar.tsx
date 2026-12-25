import { cva } from 'class-variance-authority';
import { ChevronRightIcon, InboxIcon, UserIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/forms/segmented-control';
import { BottomSheet } from '@/components/layout/bottom-sheet';
import { EmptyState } from '@/components/layout/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/i18n/format';
import { bucharestDay } from '@/lib/bucharest-time';
import { fromDateKey, shiftDateKey, weekStartKey } from '@/lib/date-keys';
import { cn } from '@/lib/utils';
import { useScheduleSearch } from '../../hooks/use-schedule-search';
import { SCHEDULE_VIEWS, type AdminInspection, type AdminInspector } from '../../inspection.types';
import { groupByBucharestDay } from '../../schedule.utils';
import { InspectionStatusPill } from '../inspection-status-pill';
import { ScheduleDateNav } from './schedule-date-nav';
import { ScheduleFilters } from './schedule-filters';
import { scheduleItemVariants } from './schedule-item-look';
import { SchedulePhoneWeek } from './schedule-phone-week';
import { ScheduleQueue } from './schedule-queue';

const WEEK_DAYS = 7;

const dayDotVariants = cva('size-1.5 rounded-full', {
  variants: {
    hasVisits: { true: '', false: 'bg-transparent' },
    hasUnassigned: { true: '', false: '' },
    isSelected: { true: '', false: '' },
  },
  compoundVariants: [
    { hasVisits: true, hasUnassigned: true, className: 'bg-warning-fill' },
    { hasVisits: true, hasUnassigned: false, isSelected: true, className: 'bg-primary-foreground' },
    { hasVisits: true, hasUnassigned: false, isSelected: false, className: 'bg-primary' },
  ],
});

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

type SchedulePhoneCalendarProps = {
  today: string;
  inspections: readonly AdminInspection[];
  queue: readonly AdminInspection[];
  inspectors: readonly AdminInspector[];
  cities: readonly { id: string; name: string }[];
  isLoading: boolean;
  isError: boolean;
  isQueueLoading: boolean;
  isQueueError: boolean;
};

export function SchedulePhoneCalendar({
  today,
  inspections,
  queue,
  inspectors,
  cities,
  isLoading,
  isError,
  isQueueLoading,
  isQueueError,
}: SchedulePhoneCalendarProps) {
  const { t } = useTranslation('inspections');
  const schedule = useScheduleSearch();
  const { search } = schedule;
  const date = search.date ?? today;
  const view = search.view;
  const isWeek = view === 'week';
  const weekKey = weekStartKey(date);
  const weekInspectorId =
    search.inspector ??
    inspectors.find((inspector) => inspector.is_active)?.user_id ??
    inspectors[0]?.user_id;
  const weekItems = inspections.filter((item) => item.inspector_id === weekInspectorId);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const dayItems = (groupByBucharestDay(inspections).get(date) ?? []).toSorted((first, second) =>
    first.starts_at.localeCompare(second.starts_at),
  );
  const openFromQueue = (inspection: AdminInspection) => {
    const isOutsideCity = search.city !== undefined && search.city !== inspection.city_id;
    schedule.update({
      date: bucharestDay(new Date(inspection.starts_at)),
      sheet: inspection.id,
      mode: undefined,
      ...(isOutsideCity ? { city: inspection.city_id, inspector: undefined } : {}),
    });
  };
  const errorState = (
    <EmptyState
      kind="error"
      title={t('schedule.phone.calendarError.title')}
      description={t('schedule.phone.calendarError.text')}
      plainBelow="md"
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <QueueBanner
        count={queue.length}
        isLoading={isQueueLoading}
        isError={isQueueError}
        onOpen={() => {
          setIsQueueOpen(true);
        }}
      />
      <section
        aria-label={t('schedule.phone.calendarLabel')}
        className="flex flex-col rounded-lg border border-card bg-card shadow-card-soft"
      >
        <div className="flex flex-col gap-3 border-b border-border-subtle p-3">
          <SegmentedControl
            options={SCHEDULE_VIEWS.map((option) => ({
              value: option,
              label: t(`schedule.toolbar.views.${option}`),
            }))}
            value={view}
            onChange={schedule.changeView}
            ariaLabel={t('schedule.toolbar.view')}
            size="control"
            isFullWidth
          />
          <ScheduleDateNav
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] justify-items-center min-[390px]:grid-cols-[auto_minmax(0,1fr)_auto_auto] max-[390px]:[&>:last-child]:col-span-3"
            date={date}
            label={
              isWeek
                ? t('schedule.week.range', {
                    from: formatDate(fromDateKey(weekKey), { day: 'numeric', month: 'short' }),
                    to: formatDate(fromDateKey(shiftDateKey(weekKey, WEEK_DAYS - 1)), {
                      day: 'numeric',
                      month: 'short',
                    }),
                  })
                : formatDate(fromDateKey(date), {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })
            }
            onDateChange={schedule.changeDate}
            onShift={(direction) => {
              schedule.changeDate(shiftDateKey(date, isWeek ? direction * WEEK_DAYS : direction));
            }}
            onToday={() => {
              schedule.changeDate(undefined);
            }}
          />
          {isWeek ? null : (
            <WeekStrip
              date={date}
              today={today}
              inspections={inspections}
              isCountKnown={!isLoading && !isError}
              onSelect={schedule.changeDate}
            />
          )}
        </div>
        <div className="border-b border-border-subtle p-3">
          <ScheduleFilters
            layout="stacked"
            isInspectorRequired={isWeek}
            shownInspectorId={weekInspectorId}
            inspectors={inspectors}
            cities={cities}
            inspectorId={search.inspector}
            cityId={search.city}
            onInspectorChange={schedule.changeInspector}
            onCityChange={schedule.changeCity}
            onReset={schedule.resetFilters}
          />
        </div>
        {isWeek ? (
          isLoading ? (
            <Skeleton className="m-3 h-130 rounded-md" />
          ) : isError ? (
            <div className="p-3">{errorState}</div>
          ) : weekInspectorId === undefined ? (
            <div className="p-3">
              <EmptyState
                title={t('schedule.phone.noInspectors.title')}
                description={t('schedule.phone.noInspectors.text')}
                plainBelow="md"
              />
            </div>
          ) : (
            <SchedulePhoneWeek
              weekKey={weekKey}
              today={today}
              inspections={weekItems}
              onSelectDay={schedule.openDay}
              onOpen={schedule.openSheet}
            />
          )
        ) : (
          <div className="flex flex-col gap-2.5 p-3">
            {isLoading ? (
              <>
                <Skeleton className="h-24 rounded-md" />
                <Skeleton className="h-24 rounded-md" />
              </>
            ) : isError ? (
              errorState
            ) : (
              <>
                <h2 className="px-0.5 text-meta font-bold tracking-label text-muted-foreground uppercase">
                  {t('schedule.phone.dayVisits', { count: dayItems.length })}
                </h2>
                {dayItems.length === 0 ? (
                  <EmptyState
                    title={t('schedule.phone.emptyDay.title')}
                    description={t('schedule.phone.emptyDay.text')}
                    plainBelow="md"
                  />
                ) : (
                  <ul className="flex flex-col gap-2">
                    {dayItems.map((item) => (
                      <li key={item.id}>
                        <VisitCard inspection={item} onOpen={schedule.openSheet} />
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </section>
      <BottomSheet
        isOpen={isQueueOpen}
        onOpenChange={setIsQueueOpen}
        title={t('schedule.queue.heading')}
        description={t('schedule.queue.count', { count: queue.length })}
      >
        <ScheduleQueue
          layout="sheet"
          inspections={queue}
          cityId={search.queueCity}
          day={search.queueDate}
          onCityChange={schedule.changeQueueCity}
          onDayChange={schedule.changeQueueDay}
          pickedId={undefined}
          draggableDay={undefined}
          onPick={openFromQueue}
          onOpen={schedule.openSheet}
        />
      </BottomSheet>
    </div>
  );
}

type QueueBannerProps = {
  count: number;
  isLoading: boolean;
  isError: boolean;
  onOpen: () => void;
};

function QueueBanner({ count, isLoading, isError, onOpen }: QueueBannerProps) {
  const { t } = useTranslation('inspections');

  if (isLoading) {
    return <Skeleton className="h-16 rounded-lg" />;
  }

  if (isError) {
    return (
      <EmptyState
        kind="error"
        title={t('schedule.phone.queueError.title')}
        description={t('schedule.phone.queueError.text')}
      />
    );
  }

  if (count === 0) {
    return (
      <p className="flex min-h-touch items-center gap-2.5 px-1 text-small text-muted-foreground">
        <InboxIcon aria-hidden className="size-4.5 shrink-0" />
        {t('schedule.phone.queueEmpty')}
      </p>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-touch w-full items-center gap-3 rounded-lg border border-warning-border bg-warning-surface px-4 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full bg-warning-fill text-caption font-bold text-foreground tabular-nums"
      >
        {count}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <strong className="text-small">{t('schedule.phone.queueBanner', { count })}</strong>
        <span className="text-meta text-muted-foreground">{t('schedule.phone.queueHint')}</span>
      </span>
      <ChevronRightIcon aria-hidden className="size-5 shrink-0" />
    </button>
  );
}

type WeekStripProps = {
  date: string;
  today: string;
  inspections: readonly AdminInspection[];
  isCountKnown: boolean;
  onSelect: (date: string) => void;
};

function WeekStrip({ date, today, inspections, isCountKnown, onSelect }: WeekStripProps) {
  const { t } = useTranslation('inspections');
  const startKey = weekStartKey(date);
  const days = Array.from({ length: WEEK_DAYS }, (_, index) => shiftDateKey(startKey, index));
  const byDay = groupByBucharestDay(inspections);

  return (
    <div role="group" aria-label={t('schedule.phone.weekLabel')} className="grid grid-cols-7 gap-1">
      {days.map((key) => {
        const day = fromDateKey(key);
        const items = byDay.get(key) ?? [];
        const hasUnassigned = items.some((item) => item.inspector_id === null);
        const isSelected = key === date;
        const isToday = key === today;
        const dayName = formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' });
        return (
          <button
            key={key}
            type="button"
            aria-pressed={isSelected}
            aria-label={
              isCountKnown
                ? t('schedule.phone.dayButton', { day: dayName, count: items.length })
                : dayName
            }
            onClick={() => {
              onSelect(key);
            }}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-md text-center outline-none focus-visible:ring-3 focus-visible:ring-ring',
              isSelected
                ? 'bg-primary text-primary-foreground'
                : 'text-foreground hover:bg-secondary',
              !isSelected && isToday && 'bg-surface-highlight',
            )}
          >
            <span
              className={cn(
                'text-meta first-letter:uppercase',
                isSelected ? 'text-primary-foreground' : 'text-muted-foreground',
              )}
            >
              {formatDate(day, { weekday: 'narrow' })}
            </span>
            <strong
              className={cn('text-small tabular-nums', !isSelected && isToday && 'text-brand')}
            >
              {formatDate(day, { day: 'numeric' })}
            </strong>
            <span
              aria-hidden
              className={dayDotVariants({
                hasVisits: items.length > 0,
                hasUnassigned,
                isSelected,
              })}
            />
          </button>
        );
      })}
    </div>
  );
}

type VisitCardProps = {
  inspection: AdminInspection;
  onOpen: (inspectionId: string) => void;
};

function VisitCard({ inspection, onOpen }: VisitCardProps) {
  const { t } = useTranslation('inspections');
  const hasInspector = inspection.inspector_id !== null;

  return (
    <button
      type="button"
      onClick={() => {
        onOpen(inspection.id);
      }}
      className={cn(
        scheduleItemVariants({ status: inspection.status }),
        'flex w-full flex-col gap-1.5 px-3.5 py-3',
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <strong className="text-small tabular-nums">
          {t('schedule.range', {
            from: formatDate(inspection.starts_at, TIME),
            to: formatDate(inspection.ends_at, TIME),
          })}
        </strong>
        <InspectionStatusPill status={inspection.status} audience="client" />
      </span>
      <span className="line-clamp-2 text-small leading-[1.35] font-semibold">
        {inspection.address_text}
      </span>
      <span className="flex items-center gap-1.5 text-meta text-muted-foreground">
        {hasInspector ? (
          <UserIcon aria-hidden className="size-3.5 shrink-0" />
        ) : (
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-warning-fill" />
        )}
        <span className={cn('truncate', !hasInspector && 'font-bold text-foreground')}>
          {hasInspector ? inspection.inspector_name : t('schedule.phone.noInspector')}
        </span>
        <span aria-hidden>·</span>
        <span className="truncate">{inspection.city_name}</span>
      </span>
    </button>
  );
}
