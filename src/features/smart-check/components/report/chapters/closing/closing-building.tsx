import { Building2Icon, InfoIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ReadyReport } from '../../../../report.types';
import { CLOSING_BUILDING_ID, reportBuilding } from '../../../../viewing.utils';
import { ClosingCard } from './closing-card';

export function ClosingBuilding({ report }: { report: ReadyReport }) {
  const { t } = useTranslation('smartCheck');
  const building = reportBuilding(report);

  return (
    <ClosingCard
      id={CLOSING_BUILDING_ID}
      eyebrow={t('report.chapters.closing.building.eyebrow')}
      title={t('report.chapters.closing.building.title')}
    >
      {building === null ? (
        <p className="text-[15px] leading-[1.55] text-muted-foreground">
          {t('report.chapters.closing.building.unknownYear')}
        </p>
      ) : (
        <div className="grid gap-3">
          <p className="flex items-center gap-2 text-[15px] font-bold">
            <Building2Icon aria-hidden className="size-4.5 flex-none text-(--ps-slate-600)" />
            {t('report.chapters.closing.building.year', { year: String(building.year) })}
          </p>
          {building.period === null ? null : (
            <>
              <p className="text-[15px]">
                {t('report.chapters.closing.building.period', {
                  period: t(`report.chapters.closing.building.periods.${building.period}.name`),
                })}
              </p>
              <div className="rounded-xl bg-muted p-3.5">
                <p className="text-[12px] font-extrabold tracking-[0.06em] text-muted-foreground uppercase">
                  {t('report.chapters.closing.building.check')}
                </p>
                <p className="mt-1 text-[14.5px] leading-[1.55]">
                  {t(`report.chapters.closing.building.periods.${building.period}.check`)}
                </p>
              </div>
            </>
          )}
        </div>
      )}
      <p className="mt-4 flex items-start gap-2 border-t border-border pt-3.5 text-[13.5px] text-muted-foreground">
        <InfoIcon aria-hidden className="mt-0.5 size-4 flex-none" />
        {t('report.chapters.closing.building.notTheBuilding')}
      </p>
    </ClosingCard>
  );
}
