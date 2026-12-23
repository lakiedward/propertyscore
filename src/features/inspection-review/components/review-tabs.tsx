import { useTranslation } from 'react-i18next';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatNumber } from '@/i18n/format';
import { REVIEW_TABS, type ReviewCounts } from '../inspection-review.types';

type ReviewTabsProps = {
  counts: ReviewCounts;
};

export function ReviewTabs({ counts }: ReviewTabsProps) {
  const { t } = useTranslation('inspectionReview');

  return (
    <TabsList variant="pill" aria-label={t('tabs.label')} className="max-md:w-full max-md:gap-0">
      {REVIEW_TABS.map((tab) => (
        <TabsTrigger
          key={tab}
          value={tab}
          className="group/status max-md:group-data-[variant=pill]/tabs-list:h-11 max-md:group-data-[variant=pill]/tabs-list:flex-1 max-md:group-data-[variant=pill]/tabs-list:gap-1 max-md:group-data-[variant=pill]/tabs-list:px-1.5"
        >
          {t(`tabs.${tab}`)}
          <span className="grid h-5.5 min-w-5.5 place-items-center rounded-full bg-on-inverse/70 px-1.5 text-meta font-extrabold tabular-nums group-data-[state=active]/status:bg-background max-md:h-5 max-md:min-w-5 max-md:px-1">
            {formatNumber(counts[tab])}
          </span>
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
