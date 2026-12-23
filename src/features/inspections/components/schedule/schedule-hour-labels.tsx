import { formatDate } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { GRID_HOURS, GRID_START_HOUR, HOUR_HEIGHT } from '../../schedule.utils';

const HOURS = Array.from({ length: GRID_HOURS }, (_, index) => GRID_START_HOUR + index);

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

type ScheduleHourLabelsProps = {
  day: Date;
  className?: string;
  labelClassName?: string;
};

export function ScheduleHourLabels({ day, className, labelClassName }: ScheduleHourLabelsProps) {
  return (
    <div className={cn('flex flex-col', className)}>
      {HOURS.map((hour) => (
        <span
          key={hour}
          className={cn(
            'box-border border-t border-border-subtle pt-1 text-right text-meta text-muted-foreground tabular-nums',
            labelClassName,
          )}
          style={{ height: HOUR_HEIGHT }}
        >
          {formatDate(new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour), TIME)}
        </span>
      ))}
    </div>
  );
}
