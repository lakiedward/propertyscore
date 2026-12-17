import { useTranslation } from 'react-i18next';
import { formatDate } from '@/i18n/format';
import { fromDateKey, shiftDateKey } from '@/lib/date-keys';
import { cn } from '@/lib/utils';
import type { AdminInspection } from '../../inspection.types';
import { dayStart, gridPosition, groupByBucharestDay } from '../../schedule.utils';
import { HOUR_GRID_STYLE, HOUR_LINES_CLASS } from './schedule-hour-grid';
import { ScheduleHourLabels } from './schedule-hour-labels';
import { scheduleItemVariants } from './schedule-item-look';

const WEEK_DAYS = 7;

const COLUMNS_CLASS = 'grid grid-cols-[40px_repeat(7,minmax(0,1fr))]';

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

type SchedulePhoneWeekProps = {
  weekKey: string;
  today: string;
  inspections: readonly AdminInspection[];
  onSelectDay: (day: string) => void;
  onOpen: (inspectionId: string) => void;
};

export function SchedulePhoneWeek({
  weekKey,
  today,
  inspections,
  onSelectDay,
  onOpen,
}: SchedulePhoneWeekProps) {
  const { t } = useTranslation('inspections');
  const days = Array.from({ length: WEEK_DAYS }, (_, index) => shiftDateKey(weekKey, index));
  const byDay = groupByBucharestDay(inspections);

  return (
    <div role="group" aria-label={t('schedule.phone.weekGrid')} className="flex flex-col">
      <div className={cn(COLUMNS_CLASS, 'border-b border-border-subtle bg-card')}>
        <span />
        {days.map((key) => {
          const day = fromDateKey(key);
          const isToday = key === today;
          return (
            <button
              key={key}
              type="button"
              aria-label={t('schedule.phone.dayButton', {
                day: formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' }),
                count: byDay.get(key)?.length ?? 0,
              })}
              onClick={() => {
                onSelectDay(key);
              }}
              className={cn(
                'touch-target flex min-h-14 flex-col items-center justify-center gap-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset',
                isToday ? 'bg-surface-highlight text-brand' : 'text-foreground hover:bg-secondary',
              )}
            >
              <span
                className={cn(
                  'text-meta uppercase',
                  isToday ? 'font-bold text-brand' : 'text-muted-foreground',
                )}
              >
                {formatDate(day, { weekday: 'narrow' })}
              </span>
              <strong className="text-small tabular-nums">
                {formatDate(day, { day: 'numeric' })}
              </strong>
            </button>
          );
        })}
      </div>
      <div className={COLUMNS_CLASS}>
        <ScheduleHourLabels day={fromDateKey(weekKey)} labelClassName="pr-1.5" />
        {days.map((key) => (
          <DayColumn
            key={key}
            dayKey={key}
            isToday={key === today}
            inspections={byDay.get(key) ?? []}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  );
}

type DayColumnProps = {
  dayKey: string;
  isToday: boolean;
  inspections: readonly AdminInspection[];
  onOpen: (inspectionId: string) => void;
};

function DayColumn({ dayKey, isToday, inspections, onOpen }: DayColumnProps) {
  const { t } = useTranslation('inspections');
  const day = dayStart(dayKey);
  const placed = assignLanes(inspections);

  return (
    <div
      className={cn(
        'relative border-l border-border-subtle',
        HOUR_LINES_CLASS,
        isToday && 'bg-surface-highlight',
      )}
      style={HOUR_GRID_STYLE}
    >
      {inspections.map((item) => {
        const position = gridPosition(item, day);
        const { lane, laneCount } = placed.get(item.id) ?? { lane: 0, laneCount: 1 };
        const time = formatDate(item.starts_at, TIME);
        return (
          <button
            key={item.id}
            type="button"
            aria-label={t('schedule.phone.visitLabel', {
              time,
              address: item.address_text,
              inspector: item.inspector_name ?? t('schedule.phone.noInspector'),
            })}
            onClick={() => {
              onOpen(item.id);
            }}
            className={cn(
              scheduleItemVariants({ status: item.status }),
              'absolute overflow-hidden border-l-3 px-0.5 pt-1 text-center',
            )}
            style={{
              top: position.top + 1,
              height: Math.max(position.height - 2, 0),
              left: `calc(${(lane / laneCount) * 100}% + 2px)`,
              width: `calc(${100 / laneCount}% - 4px)`,
            }}
          >
            {laneCount === 1 ? (
              <span aria-hidden className="block text-micro leading-tight font-bold tabular-nums">
                {time}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function assignLanes(
  inspections: readonly AdminInspection[],
): Map<string, { lane: number; laneCount: number }> {
  const placed = new Map<string, { lane: number; laneCount: number }>();
  const sorted = inspections.toSorted((first, second) =>
    first.starts_at.localeCompare(second.starts_at),
  );
  let group: string[] = [];
  let laneEnds: number[] = [];
  let groupEnd = 0;
  const closeGroup = () => {
    for (const id of group) {
      const entry = placed.get(id);
      if (entry) {
        entry.laneCount = laneEnds.length;
      }
    }
    group = [];
    laneEnds = [];
  };
  for (const item of sorted) {
    const start = new Date(item.starts_at).getTime();
    const end = new Date(item.ends_at).getTime();
    if (start >= groupEnd) {
      closeGroup();
    }
    const free = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = end;
    groupEnd = Math.max(groupEnd, end);
    group.push(item.id);
    placed.set(item.id, { lane, laneCount: 1 });
  }
  closeGroup();
  return placed;
}
