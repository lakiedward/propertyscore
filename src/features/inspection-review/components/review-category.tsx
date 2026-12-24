import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CategoryIcon } from '@/components/inspection/category-icon';
import { CollapsibleSection } from '@/components/layout/collapsible-section';
import { CollapsibleSectionTrigger } from '@/components/layout/collapsible-section-trigger';
import { CollapsibleContent } from '@/components/ui/collapsible';
import { formatInspectionScore, scoreTone } from '@/features/field-inspection';
import { localizedText } from '@/i18n/localized';
import { cn } from '@/lib/utils';
import type { ReviewGroup } from '../inspection-review.utils';

type ReviewCategoryProps = {
  group: ReviewGroup;
  score: number | null;
  problems: number;
  missing: number;
  changed: number;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  children: ReactNode;
};

export function ReviewCategory({
  group,
  score,
  problems,
  missing,
  changed,
  isOpen,
  onOpenChange,
  children,
}: ReviewCategoryProps) {
  const { t, i18n } = useTranslation('inspectionReview');
  const { category } = group;

  return (
    <CollapsibleSection
      isCollapsible
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      className="overflow-hidden rounded-lg border border-card bg-card shadow-card-soft"
    >
      <h3>
        <CollapsibleSectionTrigger look="bar">
          <span className="grid size-8 shrink-0 place-items-center rounded-thumb bg-background text-brand">
            <CategoryIcon icon={category.icon} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <strong className="truncate text-small">
              {localizedText(category.name_ro, category.name_en, i18n.language)}
            </strong>
            <span className="flex flex-wrap gap-x-2 text-caption text-muted-foreground tabular-nums">
              <span className={cn(problems > 0 && 'font-bold text-destructive')}>
                {t('list.problems', { count: problems })}
              </span>
              {missing > 0 ? (
                <span className="font-bold text-warning">
                  {t('category.missing', { count: missing })}
                </span>
              ) : null}
              {changed > 0 ? (
                <span className="font-bold text-info">
                  {t('category.changed', { count: changed })}
                </span>
              ) : null}
            </span>
          </span>
          <strong className={cn('text-body-sm tabular-nums', scoreTone(score))}>
            {score === null ? t('noScore') : formatInspectionScore(score)}
          </strong>
        </CollapsibleSectionTrigger>
      </h3>
      <CollapsibleContent>
        <div className="@container divide-y divide-border-subtle">{children}</div>
      </CollapsibleContent>
    </CollapsibleSection>
  );
}
