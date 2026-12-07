import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/i18n/format';
import { cn } from '@/lib/utils';
import type { ReadyReport } from '../../../../report.types';
import { declaredFloor, hasDeclaredDetails } from '../../../../viewing.utils';
import { ClosingCard } from './closing-card';

type DeclaredRow = {
  key: 'rooms' | 'area' | 'floor' | 'buildingFloors' | 'elevator' | 'year';
  value: string | null;
};

export function ClosingDeclared({ report }: { report: ReadyReport }) {
  const { t } = useTranslation('smartCheck');
  const prefix = 'report.chapters.closing.declared';

  const floor = declaredFloor(report.declared_floor);
  const floorValue =
    floor === null
      ? null
      : floor.kind === 'ground'
        ? t(`${prefix}.values.groundFloor`)
        : floor.kind === 'basement'
          ? t(`${prefix}.values.basement`)
          : formatNumber(floor.floor);
  const elevator = report.declared_has_elevator;

  const rows: DeclaredRow[] = [
    {
      key: 'rooms',
      value: report.declared_rooms === null ? null : formatNumber(report.declared_rooms),
    },
    {
      key: 'area',
      value:
        report.declared_area_m2 === null
          ? null
          : t(`${prefix}.values.area`, { area: formatNumber(report.declared_area_m2) }),
    },
    { key: 'floor', value: floorValue },
    {
      key: 'buildingFloors',
      value:
        report.declared_building_floors === null
          ? null
          : formatNumber(report.declared_building_floors),
    },
    {
      key: 'elevator',
      value:
        elevator === null ? null : t(elevator ? `${prefix}.values.yes` : `${prefix}.values.no`),
    },
    {
      key: 'year',
      value:
        report.declared_construction_year === null
          ? null
          : String(report.declared_construction_year),
    },
  ];

  return (
    <ClosingCard
      id="report-closing-declared"
      eyebrow={t(`${prefix}.eyebrow`)}
      title={t(`${prefix}.title`)}
    >
      {hasDeclaredDetails(report) ? (
        <dl className="grid grid-cols-1 gap-x-6 w560:grid-cols-2">
          {rows.map(({ key, value }) => (
            <div
              key={key}
              className="flex min-w-0 items-baseline justify-between gap-3 border-b border-(--ps-slate-100) py-2.5 text-[15px]"
            >
              <dt className="text-muted-foreground">{t(`${prefix}.labels.${key}`)}</dt>
              <dd
                className={cn(
                  'text-right font-bold',
                  value === null && 'font-normal text-muted-foreground',
                )}
              >
                {value ?? t(`${prefix}.notDeclared`)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-[15px] text-muted-foreground">{t(`${prefix}.none`)}</p>
      )}
    </ClosingCard>
  );
}
