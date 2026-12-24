import { useTranslation } from 'react-i18next';
import { ProductTag } from '@/components/brand/product-tag';
import { formatInspectionScore } from '@/features/field-inspection';
import { useBookingText } from '@/features/inspections';
import { formatDate } from '@/i18n/format';
import type { InspectionReport } from '../inspection-report.types';

const VISIT_DATE = { day: 'numeric', month: 'long', year: 'numeric' } as const;

type ReportSummaryProps = {
  report: InspectionReport;
};

export function ReportSummary({ report }: ReportSummaryProps) {
  const { t } = useTranslation('inspectionReport');
  const text = useBookingText();
  const { property } = report;
  const date = formatDate(report.visited_at, VISIT_DATE);
  const facts = text.factLine({
    propertyType: property.property_type,
    areaM2: property.area_m2,
    floor: property.floor,
    buildingFloors: property.building_floors,
    yearBuilt: property.year_built,
  });

  return (
    <article className="overflow-hidden rounded-xl border border-card bg-card shadow-card-soft">
      <div className="flex flex-col gap-4 bg-surface-inverse p-4.5 text-on-inverse sm:flex-row sm:items-end sm:justify-between md:p-6">
        <div className="flex min-w-0 flex-col gap-2">
          <span className="flex flex-wrap items-center gap-2.5">
            <ProductTag product="physical" />
            <span className="text-small tabular-nums">
              {t('number', { number: report.number })}
            </span>
          </span>
          <h2 className="text-title-xs leading-tight font-extrabold wrap-anywhere">
            {text.addressLine(property.address_text, property.city_name)}
          </h2>
          <p className="text-small">{facts}</p>
          <p className="text-small">
            {report.inspector_name
              ? t('visitedBy', { date, name: report.inspector_name })
              : t('visited', { date })}
          </p>
        </div>
        <div className="flex shrink-0 flex-col sm:items-end">
          <span className="text-small font-bold">{t('score.label')}</span>
          {report.score === null ? (
            <strong className="text-lead font-bold">{t('score.none')}</strong>
          ) : (
            <span className="flex items-baseline gap-1">
              <strong className="text-title-lg leading-none font-extrabold">
                {formatInspectionScore(report.score)}
              </strong>
              <span className="text-lg font-bold">{t('score.outOf')}</span>
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-2 p-4.5 text-small leading-copy text-muted-foreground md:px-6">
        <p>{t('score.about')}</p>
        <p>{t('disclaimer', { date })}</p>
      </div>
    </article>
  );
}
