import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ProductTag } from '@/components/brand/product-tag';
import { Button } from '@/components/ui/button';
import { inspectionQueries, useBookingText } from '@/features/inspections';
import { formatDate } from '@/i18n/format';

type InspectionReportListProps = {
  userId: string;
};

export function InspectionReportList({ userId }: InspectionReportListProps) {
  const { t } = useTranslation(['inspectionReport', 'common']);
  const text = useBookingText();
  const titleId = useId();
  const inspections = useQuery(inspectionQueries.mine(userId));

  if (inspections.isError && !inspections.data) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-card bg-card px-4 py-3 text-small shadow-card-soft"
      >
        <span>{t('list.error')}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="touch-target"
          onClick={() => void inspections.refetch()}
        >
          {t('common:actions.retry')}
        </Button>
      </div>
    );
  }

  const ready = (inspections.data ?? [])
    .filter((inspection) => inspection.status === 'book_ready')
    .toSorted((first, second) => second.starts_at.localeCompare(first.starts_at));
  if (ready.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2.5">
      <h2 id={titleId} className="text-title-2xs font-bold">
        {t('list.title')}
      </h2>
      <ul className="flex flex-col gap-2">
        {ready.map((inspection) => (
          <li key={inspection.id}>
            <Link
              to="/account/inspections/$inspectionId"
              params={{ inspectionId: inspection.id }}
              className="flex min-h-16 items-center gap-3 rounded-lg border border-card bg-card px-4 py-3 shadow-card-soft outline-none hover:border-border-strong focus-visible:ring-3 focus-visible:ring-ring"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <strong className="text-body-sm leading-snug font-bold">
                  {text.addressLine(inspection.address_text, inspection.city_name)}
                </strong>
                <span className="text-caption text-muted-foreground tabular-nums">
                  {t('list.meta', {
                    number: inspection.number,
                    date: formatDate(inspection.starts_at),
                  })}
                </span>
              </span>
              <ProductTag product="physical" className="max-sm:hidden" />
              <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-brand" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
