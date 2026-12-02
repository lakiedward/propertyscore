import { MapPinIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { UnreachableRow } from '../../../accessibility.utils';
import { KIND_ICONS } from './destination-icons';

type UnreachableDestinationRowProps = {
  row: UnreachableRow;
};

export function UnreachableDestinationRow({ row }: UnreachableDestinationRowProps) {
  const { t, i18n } = useTranslation('smartCheck');
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ro';
  const Icon = KIND_ICONS[row.kind] ?? MapPinIcon;
  const note =
    row.maxMinutes === null
      ? t('report.chapters.accessibility.unreachable.noLimit')
      : t('report.chapters.accessibility.unreachable.overLimit', { minutes: row.maxMinutes });

  return (
    <div
      role="group"
      aria-label={`${row.label[language]}: ${note}`}
      className="grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-thumb border-t border-border-subtle px-1 py-3 text-left first:border-t-transparent w760:grid-cols-[44px_minmax(0,1.1fr)_minmax(0,1fr)_92px] w760:gap-4 w760:px-2"
    >
      <span
        aria-hidden="true"
        className="row-span-2 grid size-10 place-items-center rounded-icon bg-report-context-surface text-muted-foreground w760:row-span-1 w760:size-11"
      >
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.75">
        <b className="text-[16px] leading-snug font-bold">
          {row.label[language]}
          {row.tag ? (
            <em className="ml-1 rounded-md bg-report-context-surface px-1.5 py-0.5 align-[1px] text-[11.5px] font-extrabold text-muted-foreground not-italic">
              {row.tag}
            </em>
          ) : null}
        </b>
        <small className="text-[13px] text-muted-foreground">
          {t('report.chapters.accessibility.unreachable.byCar', { minutes: row.carMinutes })}
        </small>
      </span>
      <span className="col-span-2 flex min-h-5 items-center rounded-md bg-report-context-surface px-2 py-0.5 text-[11.5px] font-bold text-muted-foreground w760:col-span-1 w760:col-start-3 w760:row-start-1">
        {note}
      </span>
      <span className="col-start-3 row-start-1 text-right text-[14px] font-bold text-muted-foreground w760:col-start-4">
        <b className="text-[22px] font-extrabold tracking-[-0.03em] tabular-nums w760:text-[26px]">
          {row.maxMinutes === null ? '–' : `${String(row.maxMinutes)}+`}
        </b>{' '}
        {t('report.chapters.accessibility.min')}
      </span>
    </div>
  );
}
