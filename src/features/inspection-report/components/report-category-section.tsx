import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CategoryIcon } from '@/components/inspection/category-icon';
import { CollapsibleSection } from '@/components/layout/collapsible-section';
import { CollapsibleSectionTrigger } from '@/components/layout/collapsible-section-trigger';
import { Button } from '@/components/ui/button';
import { CollapsibleContent } from '@/components/ui/collapsible';
import {
  fieldInspectionQueries,
  formatInspectionScore,
  scoreTone,
} from '@/features/field-inspection';
import { localizedText } from '@/i18n/localized';
import { cn } from '@/lib/utils';
import type { ReportCategory } from '../inspection-report.types';
import { countAnswers } from '../inspection-report.utils';
import { ReportQuestionItem } from './report-question-item';

type ReportCategorySectionProps = {
  category: ReportCategory;
  firstNumber: number;
};

export function ReportCategorySection({ category, firstNumber }: ReportCategorySectionProps) {
  const { t, i18n } = useTranslation('inspectionReport');
  const problems = countAnswers(category, 'problem');
  const acceptable = countAnswers(category, 'acceptable');

  return (
    <CollapsibleSection
      isCollapsible
      className="overflow-hidden rounded-lg border border-card bg-card shadow-card-soft"
    >
      <h3>
        <CollapsibleSectionTrigger look="bar" className="min-h-16">
          <span className="grid size-9 shrink-0 place-items-center rounded-thumb bg-secondary text-brand">
            <CategoryIcon icon={category.icon} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <strong className="text-body-sm leading-snug font-bold">
              {localizedText(category.name_ro, category.name_en, i18n.language)}
            </strong>
            <span
              className={cn(
                'text-caption',
                problems > 0 ? 'font-bold text-destructive' : 'text-muted-foreground',
              )}
            >
              {problems > 0
                ? t('categories.problems', { count: problems })
                : category.score === null
                  ? t('categories.notApplicable')
                  : acceptable > 0
                    ? t('categories.acceptable', { count: acceptable })
                    : t('categories.noProblems')}
            </span>
          </span>
          {category.score === null ? null : (
            <span className="flex shrink-0 items-baseline gap-0.5 tabular-nums">
              <span className="sr-only">{t('score.label')}</span>
              <strong className={cn('text-lead-sm font-extrabold', scoreTone(category.score))}>
                {formatInspectionScore(category.score)}
              </strong>
              <span className="text-caption text-muted-foreground">{t('score.outOf')}</span>
            </span>
          )}
        </CollapsibleSectionTrigger>
      </h3>
      <CollapsibleContent>
        <CategoryQuestions category={category} firstNumber={firstNumber} />
      </CollapsibleContent>
    </CollapsibleSection>
  );
}

function CategoryQuestions({ category, firstNumber }: ReportCategorySectionProps) {
  const { t } = useTranslation(['inspectionReport', 'common']);
  const photoPaths = category.questions.flatMap((question) =>
    question.photos.map((photo) => photo.path),
  );
  const queryClient = useQueryClient();
  const linksQuery = fieldInspectionQueries.photoUrls(photoPaths);
  const links = useQuery({
    ...linksQuery,
    enabled: photoPaths.length > 0,
  });

  return (
    <>
      {links.isError && !links.data ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-3.5 py-2.5 text-small md:px-4.5"
        >
          <span>{t('photos.error')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="touch-target"
            onClick={() => void links.refetch()}
          >
            {t('common:actions.retry')}
          </Button>
        </div>
      ) : null}
      <ol className="flex flex-col divide-y divide-border-subtle">
        {category.questions.map((question, index) => (
          <li key={question.id}>
            <ReportQuestionItem
              question={question}
              number={firstNumber + index}
              links={links.data}
              isLoadingLinks={links.isPending}
              onLinksNeeded={() => {
                queryClient.query(linksQuery).catch(() => undefined);
              }}
            />
          </li>
        ))}
      </ol>
    </>
  );
}
