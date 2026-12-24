import { PhoneIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CollapsibleSection } from '@/components/layout/collapsible-section';
import { CollapsibleSectionTrigger } from '@/components/layout/collapsible-section-trigger';
import { CollapsibleContent } from '@/components/ui/collapsible';
import { formatInspectionScore, scoreTone } from '@/features/field-inspection';
import { formatDateTime, formatNumber } from '@/i18n/format';
import { cn } from '@/lib/utils';
import type { InspectionReview } from '../inspection-review.types';

type ReviewSummaryProps = {
  review: InspectionReview['review'];
  isCollapsible: boolean;
};

export function ReviewSummary({ review, isCollapsible }: ReviewSummaryProps) {
  const { t } = useTranslation('inspectionReview');
  const { property } = review;
  const total = review.categories.reduce((sum, item) => sum + item.total, 0);
  const facts = [
    { key: 'client', value: review.client_name },
    {
      key: 'home',
      value: [
        t('summary.area', { area: formatNumber(property.area_m2) }),
        property.floor !== null && property.building_floors !== null
          ? t('summary.floor', { floor: property.floor, floors: property.building_floors })
          : null,
        property.year_built === null ? null : t('summary.year', { year: property.year_built }),
      ]
        .filter((fact) => fact !== null)
        .join(' · '),
    },
    { key: 'visit', value: formatDateTime(review.starts_at) },
    { key: 'submitted', value: formatDateTime(review.submitted_at) },
    {
      key: 'resubmitted',
      value: review.resubmitted_at ? formatDateTime(review.resubmitted_at) : null,
    },
    { key: 'confirmedBy', value: review.completion_confirmed_by },
  ] as const;

  return (
    <section
      aria-label={t('summary.label')}
      className="flex flex-col rounded-lg border border-card bg-card shadow-card-soft"
    >
      <dl className="grid grid-cols-4 divide-x divide-border-subtle py-3 text-center">
        <Figure
          label={t(
            review.review_status === 'changes_requested'
              ? 'summary.provisionalScore'
              : 'summary.score',
          )}
          className={scoreTone(review.score)}
        >
          {review.score === null ? t('noScore') : formatInspectionScore(review.score)}
        </Figure>
        <Figure label={t('summary.notApplicable')}>
          {t('summary.ofTotal', { count: review.not_applicable_count, total })}
        </Figure>
        <Figure
          label={t('summary.problems')}
          className={review.problem_count > 0 ? 'text-destructive' : undefined}
        >
          {formatNumber(review.problem_count)}
        </Figure>
        <Figure
          label={t('summary.missing')}
          className={review.missing.length > 0 ? 'text-warning' : undefined}
        >
          {formatNumber(review.missing.length)}
        </Figure>
      </dl>
      <CollapsibleSection isCollapsible={isCollapsible} className="border-t border-border-subtle">
        {isCollapsible ? (
          <CollapsibleSectionTrigger look="bar">
            <span className="text-small font-bold">{t('summary.details')}</span>
          </CollapsibleSectionTrigger>
        ) : null}
        <CollapsibleContent>
          <dl className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 gap-y-1.5 px-3.5 py-3 text-small">
            <dt className="text-muted-foreground">{t('summary.facts.inspector')}</dt>
            <dd className="font-semibold">
              {review.inspector_name ?? t('list.noInspector')}
              {review.inspector_phone ? (
                <a
                  href={`tel:${review.inspector_phone}`}
                  className="touch-target ml-2 inline-flex items-center gap-1 text-brand underline underline-offset-3 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <PhoneIcon aria-hidden className="size-3.5" />
                  {review.inspector_phone}
                </a>
              ) : null}
            </dd>
            {facts.map((fact) =>
              fact.value ? (
                <div key={fact.key} className="contents">
                  <dt className="text-muted-foreground">{t(`summary.facts.${fact.key}`)}</dt>
                  <dd className="font-semibold">{fact.value}</dd>
                </div>
              ) : null,
            )}
          </dl>
        </CollapsibleContent>
      </CollapsibleSection>
    </section>
  );
}

type FigureProps = {
  label: string;
  className?: string | undefined;
  children: string;
};

function Figure({ label, className, children }: FigureProps) {
  return (
    <div className="flex flex-col-reverse justify-end gap-0.5 px-1">
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className={cn('text-title-2xs font-extrabold tabular-nums', className)}>{children}</dd>
    </div>
  );
}
