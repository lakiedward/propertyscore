import { MapPinIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import {
  transitModeKey,
  type DestinationRow as Row,
  type TripLeg,
} from '../../../accessibility.utils';
import { formatDistanceM } from '../../../safety.utils';
import { KIND_ICONS } from './destination-icons';
import { LineChip } from './line-chip';

const LEG_CLASSES: Readonly<Record<TripLeg['kind'], string>> = {
  walk: 'bg-muted-foreground',
  wait: 'bg-warning-fill',
  ride: '',
};

const MIN_LEG_FLEX = 2;

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

type DestinationRowProps = {
  row: Row;
  isPick?: boolean;
  isSelected: boolean;
  onSelect: (id: string) => void;
};

export function DestinationRow({ row, isPick = false, isSelected, onSelect }: DestinationRowProps) {
  const { t, i18n } = useTranslation('smartCheck');
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ro';
  const Icon = KIND_ICONS[row.kind] ?? MapPinIcon;
  const name = row.label[language];
  const mode = row.line
    ? t(`report.chapters.accessibility.modes.${transitModeKey(row.line.mode)}`)
    : null;
  // The row button names itself, so its badge is not read on its own: the line goes into the row name.
  const lineLabel =
    row.line && mode !== null
      ? t('report.chapters.accessibility.lineLabel', { Mode: capitalize(mode), ref: row.line.ref })
      : null;

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={
        row.carDistanceM === null
          ? lineLabel !== null && row.line?.ref && !row.isWalkOnly
            ? t('report.chapters.accessibility.rowLabelWithLine', {
                name,
                minutes: row.minutes,
                line: lineLabel,
              })
            : t('report.chapters.accessibility.rowLabel', { name, minutes: row.minutes })
          : t('report.chapters.accessibility.car.rowLabel', {
              name,
              minutes: row.minutes,
              distance: formatDistanceM(row.carDistanceM),
            })
      }
      onClick={() => {
        onSelect(row.id);
      }}
      className={cn(
        'grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-thumb border-t border-border-subtle px-1 py-3 text-left transition-colors first:border-t-transparent hover:bg-report-summary-soft focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none w760:grid-cols-[44px_minmax(0,1.1fr)_minmax(0,1fr)_92px] w760:gap-4 w760:px-2',
      )}
      style={
        isSelected
          ? {
              backgroundColor: `color-mix(in srgb, var(${row.swatch.token}) 8%, var(--card))`,
              boxShadow: `inset 3px 0 0 var(${row.swatch.token})`,
            }
          : undefined
      }
    >
      <span
        aria-hidden="true"
        className="row-span-2 grid size-10 place-items-center rounded-icon w760:row-span-1 w760:size-11"
        style={{
          backgroundColor: `color-mix(in srgb, var(${row.swatch.token}) 13%, var(--card))`,
          color: `var(${row.swatch.token})`,
        }}
      >
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.75">
        <b className="text-[16px] leading-snug font-bold">
          {name}
          {row.tag ? (
            <em className="ml-1 rounded-md bg-report-context-surface px-1.5 py-0.5 align-[1px] text-[11.5px] font-extrabold text-muted-foreground not-italic">
              {row.tag}
            </em>
          ) : null}
        </b>
        <small className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
          {row.carDistanceM !== null ? (
            formatDistanceM(row.carDistanceM)
          ) : row.isWalkOnly && row.walkDistanceM !== null && isPick ? (
            t('report.chapters.accessibility.walkDistance', {
              distance: formatDistanceM(row.walkDistanceM),
            })
          ) : row.isWalkOnly ? (
            t('report.chapters.accessibility.walkFaster', { minutes: row.minutes })
          ) : (
            // One inline run: on a phone the text wraps after the badge, not onto a line of its own.
            <span className="min-w-0 leading-5">
              {row.line ? (
                <LineChip
                  reference={row.line.ref}
                  colour={row.line.colour}
                  className="mr-1.5 align-middle"
                  label={lineLabel ?? undefined}
                />
              ) : null}
              {mode !== null && row.boardingStop ? (
                <span>
                  {t('report.chapters.accessibility.fromStopWithMode', {
                    mode,
                    stop: row.boardingStop,
                  })}
                </span>
              ) : mode !== null ? (
                <span>{t('report.chapters.accessibility.withMode', { mode })}</span>
              ) : row.boardingStop ? (
                <span>
                  {t('report.chapters.accessibility.fromStop', { stop: row.boardingStop })}
                </span>
              ) : null}
            </span>
          )}
        </small>
      </span>
      {row.carDistanceM === null ? (
        <span className="col-span-2 flex h-5 gap-0.5 overflow-hidden rounded-md w760:col-span-1 w760:col-start-3 w760:row-start-1">
          {row.legs.map((leg) => (
            <i
              key={leg.kind}
              title={t(`report.chapters.accessibility.legs.${leg.kind}`, { minutes: leg.minutes })}
              className={cn(
                'grid min-w-0 place-content-center overflow-hidden text-[0px] font-extrabold text-on-inverse not-italic w760:text-[10.5px]',
                LEG_CLASSES[leg.kind],
                leg.kind === 'ride' && row.swatch.fill,
              )}
              style={{ flex: Math.max(leg.minutes, MIN_LEG_FLEX) }}
            >
              {row.isWalkOnly
                ? t('report.chapters.accessibility.legs.walk', { minutes: leg.minutes })
                : leg.minutes}
            </i>
          ))}
        </span>
      ) : null}
      <span className="col-start-3 row-start-1 text-right text-[14px] font-bold text-muted-foreground w760:col-start-4">
        <b
          className="text-[22px] font-extrabold tracking-[-0.03em] tabular-nums w760:text-[26px]"
          style={{ color: `var(${row.swatch.token})` }}
        >
          {row.minutes}
        </b>{' '}
        {t('report.chapters.accessibility.min')}
      </span>
    </button>
  );
}
