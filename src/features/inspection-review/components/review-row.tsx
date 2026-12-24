import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { formatInspectionScore, scoreTone } from '@/features/field-inspection';
import { formatRelative } from '@/i18n/format';
import { cn } from '@/lib/utils';
import type { ReviewListItem, ReviewTab } from '../inspection-review.types';

type ReviewRowProps = {
  item: ReviewListItem;
  tab: ReviewTab;
};

export function ReviewRow({ item, tab }: ReviewRowProps) {
  const { t } = useTranslation('inspectionReview');
  const isResubmitted = tab === 'submitted' && item.resubmitted_at !== null;
  const since = tab === 'approved' ? (item.approved_at ?? item.waiting_since) : item.waiting_since;

  return (
    <Link
      to="/admin/inspections/$inspectionId"
      params={{ inspectionId: item.id }}
      search={{ tab }}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-3.5 py-2.5 hover:bg-background focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset md:px-4.5"
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <strong className="truncate text-small font-bold text-foreground">
          {t('list.title', { number: item.number, address: item.address_text })}
        </strong>
        <span className="flex items-center gap-x-1.5 text-caption text-muted-foreground max-[359px]:flex-wrap">
          <span className="max-w-full min-w-0 truncate">
            {t(tab === 'changes_requested' ? 'list.placeWithInspector' : 'list.place', {
              city: item.city_name,
              inspector: item.inspector_name ?? t('list.noInspector'),
            })}
          </span>
          {tab === 'changes_requested' && !item.is_inspector_active ? (
            <span className="shrink-0 font-bold text-warning">{t('list.inactiveInspector')}</span>
          ) : null}
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 text-caption text-muted-foreground tabular-nums">
          <span className={cn(item.problem_count > 0 && 'font-bold text-destructive')}>
            {t('list.problems', { count: item.problem_count })}
          </span>
          <span className={cn(item.not_applicable_count > 0 && 'font-bold text-foreground')}>
            {t('list.notApplicable', { count: item.not_applicable_count })}
          </span>
          <span className={cn(isResubmitted && 'text-info')}>
            {t(`list.since.${isResubmitted ? 'resubmitted' : tab}`, {
              when: formatRelative(since, undefined, 'short'),
            })}
          </span>
        </span>
      </span>
      <span className="flex flex-col items-end">
        <strong className={cn('text-h4 font-extrabold tabular-nums', scoreTone(item.score))}>
          {item.score === null ? t('noScore') : formatInspectionScore(item.score)}
        </strong>
        {tab === 'changes_requested' ? (
          <span className="text-meta text-muted-foreground">{t('list.scoreWhenSent')}</span>
        ) : null}
      </span>
    </Link>
  );
}
