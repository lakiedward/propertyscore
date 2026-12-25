import { useTranslation } from 'react-i18next';
import { formatBucharestDate } from '@/i18n/format';
import type { VisitMark } from '../../inspection.types';
import { visitTimeText } from '../../visit-decisions.utils';

const MOMENT = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } as const;

type VisitMarkFactsProps = {
  mark: VisitMark;
};

export function VisitMarkFacts({ mark }: VisitMarkFactsProps) {
  const { t } = useTranslation('inspections');
  const { access_reason: reason, access_reported_at: reportedAt, told_by: toldBy } = mark;
  const calls = mark.call_times ?? [];
  if (reportedAt === null && mark.arrived_at === null && calls.length === 0) {
    return null;
  }
  const facts = [
    {
      key: 'reason',
      value: reason === null ? null : t(`schedule.mark.reasons.${reason}`),
      sub:
        reason === 'told_cancelled'
          ? t(toldBy === 'client' ? 'schedule.mark.toldByClient' : 'schedule.mark.toldByOther')
          : null,
    },
    {
      key: 'arrived',
      value: mark.arrived_at === null ? null : visitTimeText(mark.arrived_at),
      sub: t('schedule.mark.declared'),
    },
    {
      key: 'recorded',
      value:
        mark.arrival_recorded_at === null
          ? t('schedule.mark.notRecorded')
          : visitTimeText(mark.arrival_recorded_at),
      sub: null,
    },
    {
      key: 'calls',
      value: calls.length === 0 ? t('schedule.mark.noCalls') : calls.map(visitTimeText).join(', '),
      sub: calls.length === 0 ? null : t('schedule.mark.declared'),
    },
    {
      key: 'sent',
      value: reportedAt === null ? null : formatBucharestDate(reportedAt, MOMENT),
      sub: null,
    },
    { key: 'note', value: mark.access_note, sub: null },
  ] as const;

  return (
    <dl className="flex flex-col text-small">
      {facts.map(({ key, value, sub }) =>
        value === null ? null : (
          <div
            key={key}
            className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 border-t border-border-subtle py-2"
          >
            <dt className="text-muted-foreground">{t(`schedule.mark.rows.${key}`)}</dt>
            <dd className="flex min-w-0 flex-col tabular-nums">
              <strong className="wrap-anywhere whitespace-pre-line">{value}</strong>
              {sub === null ? null : <span className="text-muted-foreground">{sub}</span>}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}
