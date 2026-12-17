import { ChevronRightIcon, InboxIcon, RotateCcwIcon, UserIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchSelect } from '@/components/forms/search-select';
import { SegmentedControl } from '@/components/forms/segmented-control';
import { BottomSheet } from '@/components/layout/bottom-sheet';
import { EmptyState } from '@/components/layout/empty-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/i18n/format';
import { bucharestDay } from '@/lib/bucharest-time';
import { fromDateKey, shiftDateKey, weekStartKey } from '@/lib/date-keys';
import { cn } from '@/lib/utils';
import {
  SCHEDULE_VIEWS,
  type AdminInspection,
  type AdminInspector,
  type ScheduleView,
} from '../../inspection.types';
import { InspectionStatusPill } from '../inspection-status-pill';
import { CityFilterSelect } from './city-filter-select';
import { ScheduleDateNav } from './schedule-date-nav';
import { ScheduleFilterField } from './schedule-filter-field';
import { scheduleItemVariants } from './schedule-item-look';
import { SchedulePhoneWeek } from './schedule-phone-week';
import { ScheduleQueue } from './schedule-queue';

const WEEK_DAYS = 7;

const ALL_INSPECTORS = 'all';

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

type SchedulePhoneCalendarProps = {
  view: ScheduleView;
  date: string;
  today: string;
  inspections: readonly AdminInspection[];
  queue: readonly AdminInspection[];
  inspectors: readonly AdminInspector[];
  cities: readonly { id: string; name: string }[];
  cityId: string | undefined;
  inspectorId: string | undefined;
  queueCityId: string | undefined;
  queueDay: string | undefined;
  isLoading: boolean;
  onViewChange: (view: ScheduleView) => void;
  onOpenDay: (day: string) => void;
  onDateChange: (date: string | undefined) => void;
  onCityChange: (cityId: string | undefined) => void;
  onInspectorChange: (inspectorId: string | undefined) => void;
  onReset: () => void;
  onQueueCityChange: (cityId: string | undefined) => void;
  onQueueDayChange: (day: string | undefined) => void;
  onOpen: (inspectionId: string) => void;
};

export function SchedulePhoneCalendar({
  view,
  date,
  today,
  inspections,
  queue,
  inspectors,
  cities,
  cityId,
  inspectorId,
  queueCityId,
  queueDay,
  isLoading,
  onViewChange,
  onOpenDay,
  onDateChange,
  onCityChange,
  onInspectorChange,
  onReset,
  onQueueCityChange,
  onQueueDayChange,
  onOpen,
}: SchedulePhoneCalendarProps) {
  const isWeek = view === 'week';
  const weekKey = weekStartKey(date);
  const weekInspectorId =
    inspectorId ??
    inspectors.find((inspector) => inspector.is_active)?.user_id ??
    inspectors[0]?.user_id;
  const weekItems = inspections.filter((item) => item.inspector_id === weekInspectorId);
  const inspectorOptions = inspectors.map((inspector) => ({
    value: inspector.user_id,
    label: inspector.full_name ?? '',
  }));
  const { t } = useTranslation('inspections');
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const cityPickerId = useId();
  const inspectorPickerId = useId();
  const dayItems = inspections
    .filter((item) => bucharestDay(new Date(item.starts_at)) === date)
    .toSorted((first, second) => first.starts_at.localeCompare(second.starts_at));

  return (
    <div className="flex flex-col gap-4">
      <QueueBanner
        count={queue.length}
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
            onChange={onViewChange}
            ariaLabel={t('schedule.toolbar.view')}
            size="control"
            isFullWidth
          />
          <ScheduleDateNav
            className="flex-nowrap justify-between"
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
            onDateChange={onDateChange}
            onShift={(direction) => {
              onDateChange(shiftDateKey(date, isWeek ? direction * WEEK_DAYS : direction));
            }}
            onToday={() => {
              onDateChange(undefined);
            }}
          />
          {isWeek ? null : (
            <WeekStrip
              date={date}
              today={today}
              inspections={inspections}
              onSelect={onDateChange}
            />
          )}
        </div>
        <div className="flex flex-col gap-2 border-b border-border-subtle p-3">
          <div className="grid grid-cols-2 gap-2">
            <ScheduleFilterField label={t('schedule.toolbar.city')} htmlFor={cityPickerId}>
              <CityFilterSelect
                id={cityPickerId}
                cities={cities}
                value={cityId}
                onChange={onCityChange}
              />
            </ScheduleFilterField>
            <ScheduleFilterField
              label={t('schedule.toolbar.inspector')}
              htmlFor={inspectorPickerId}
            >
              <SearchSelect
                id={inspectorPickerId}
                value={isWeek ? (weekInspectorId ?? null) : (inspectorId ?? ALL_INSPECTORS)}
                options={
                  isWeek
                    ? inspectorOptions
                    : [
                        { value: ALL_INSPECTORS, label: t('schedule.toolbar.allInspectors') },
                        ...inspectorOptions,
                      ]
                }
                onChange={(value) => {
                  onInspectorChange(value === ALL_INSPECTORS ? undefined : value);
                }}
                placeholder={t('schedule.toolbar.allInspectors')}
                searchPlaceholder={t('schedule.availability.search')}
                emptyText={t('schedule.availability.noMatch')}
              />
            </ScheduleFilterField>
          </div>
          {cityId || inspectorId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="touch-target -ml-2 self-start text-brand"
              onClick={onReset}
            >
              <RotateCcwIcon aria-hidden />
              {t('schedule.resetFilters')}
            </Button>
          ) : null}
        </div>
        {isWeek ? (
          isLoading ? (
            <Skeleton className="m-3 h-130 rounded-md" />
          ) : weekInspectorId === undefined ? (
            <div className="p-3">
              <EmptyState
                title={t('schedule.phone.noInspectors.title')}
                description={t('schedule.phone.noInspectors.text')}
                isPlainOnPhones
              />
            </div>
          ) : (
            <SchedulePhoneWeek
              weekKey={weekKey}
              today={today}
              inspections={weekItems}
              onSelectDay={onOpenDay}
              onOpen={onOpen}
            />
          )
        ) : (
          <div className="flex flex-col gap-2.5 p-3">
            <h2 className="px-0.5 text-meta font-bold tracking-label text-muted-foreground uppercase">
              {t('schedule.phone.dayVisits', { count: dayItems.length })}
            </h2>
            {isLoading ? (
              <>
                <Skeleton className="h-24 rounded-md" />
                <Skeleton className="h-24 rounded-md" />
              </>
            ) : dayItems.length === 0 ? (
              <EmptyState
                title={t('schedule.phone.emptyDay.title')}
                description={t('schedule.phone.emptyDay.text')}
                isPlainOnPhones
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {dayItems.map((item) => (
                  <li key={item.id}>
                    <VisitCard inspection={item} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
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
          cityId={queueCityId}
          day={queueDay}
          onCityChange={onQueueCityChange}
          onDayChange={onQueueDayChange}
          pickedId={undefined}
          draggableDay={undefined}
          onPick={(inspection) => {
            onOpen(inspection.id);
          }}
          onOpen={onOpen}
        />
      </BottomSheet>
    </div>
  );
}

type QueueBannerProps = {
  count: number;
  onOpen: () => void;
};

function QueueBanner({ count, onOpen }: QueueBannerProps) {
  const { t } = useTranslation('inspections');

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
  onSelect: (date: string) => void;
};

function WeekStrip({ date, today, inspections, onSelect }: WeekStripProps) {
  const { t } = useTranslation('inspections');
  const startKey = weekStartKey(date);
  const days = Array.from({ length: WEEK_DAYS }, (_, index) => shiftDateKey(startKey, index));
  const byDay = new Map<string, AdminInspection[]>();
  for (const item of inspections) {
    const key = bucharestDay(new Date(item.starts_at));
    byDay.set(key, [...(byDay.get(key) ?? []), item]);
  }

  return (
    <div role="group" aria-label={t('schedule.phone.weekLabel')} className="grid grid-cols-7 gap-1">
      {days.map((key) => {
        const day = fromDateKey(key);
        const items = byDay.get(key) ?? [];
        const hasUnassigned = items.some((item) => item.inspector_id === null);
        const isSelected = key === date;
        const isToday = key === today;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={isSelected}
            aria-label={t('schedule.phone.dayButton', {
              day: formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' }),
              count: items.length,
            })}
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
              {day.getDate()}
            </strong>
            <span
              aria-hidden
              className={cn(
                'size-1.5 rounded-full',
                items.length === 0
                  ? 'bg-transparent'
                  : hasUnassigned
                    ? 'bg-warning-fill'
                    : isSelected
                      ? 'bg-primary-foreground'
                      : 'bg-primary',
              )}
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
