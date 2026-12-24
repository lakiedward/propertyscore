import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { inspectionReportQueries } from '../api/inspection-report.queries';
import { firstQuestionNumbers } from '../inspection-report.utils';
import { ReportAgreement } from './report-agreement';
import { ReportCategorySection } from './report-category-section';
import { ReportSummary } from './report-summary';

type InspectionReportPageProps = {
  inspectionId: string;
};

export function InspectionReportPage({ inspectionId }: InspectionReportPageProps) {
  const { t } = useTranslation('inspectionReport');
  const categoriesId = useId();
  const { data: report } = useSuspenseQuery(inspectionReportQueries.detail(inspectionId));
  const firstNumbers = firstQuestionNumbers(report.categories);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <Button asChild variant="ghost" size="sm" className="touch-target -ml-2 self-start">
        <Link to="/account/reports">
          <ArrowLeftIcon aria-hidden />
          {t('back')}
        </Link>
      </Button>
      <ReportSummary report={report} />
      <section aria-labelledby={categoriesId} className="flex flex-col gap-2.5">
        <h2 id={categoriesId} className="text-title-2xs font-bold">
          {t('categories.title')}
        </h2>
        <ul className="flex flex-col gap-2">
          {report.categories.map((category, index) => (
            <li key={category.id}>
              <ReportCategorySection category={category} firstNumber={firstNumbers[index] ?? 1} />
            </li>
          ))}
        </ul>
      </section>
      {report.consent ? <ReportAgreement consent={report.consent} /> : null}
    </div>
  );
}
