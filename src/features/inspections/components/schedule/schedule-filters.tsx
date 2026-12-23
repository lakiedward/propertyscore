import { cva } from 'class-variance-authority';
import { RotateCcwIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchSelect } from '@/components/forms/search-select';
import { SegmentedControl } from '@/components/forms/segmented-control';
import { Button } from '@/components/ui/button';
import { SCHEDULE_VIEWS, type AdminInspector, type ScheduleView } from '../../inspection.types';
import { CityFilterSelect } from './city-filter-select';
import { ScheduleFilterField } from './schedule-filter-field';

const ALL = 'all';

const cityFieldVariants = cva('', {
  variants: {
    layout: { row: 'w-48 md:max-lg:w-auto md:max-lg:min-w-40 md:max-lg:flex-1', stacked: '' },
  },
});

const inspectorFieldVariants = cva('', {
  variants: {
    layout: { row: 'w-56 md:max-lg:w-auto md:max-lg:min-w-40 md:max-lg:flex-1', stacked: '' },
  },
});

const resetVariants = cva('touch-target text-brand', {
  variants: {
    layout: { row: '', stacked: '-ml-2 self-start' },
  },
});

type CommonProps = {
  inspectors: readonly AdminInspector[];
  cities: readonly { id: string; name: string }[];
  inspectorId: string | undefined;
  cityId: string | undefined;
  onInspectorChange: (inspectorId: string | undefined) => void;
  onCityChange: (cityId: string | undefined) => void;
  onReset: () => void;
};

type ScheduleFiltersProps = CommonProps &
  (
    | { layout?: 'row'; view: ScheduleView; onViewChange: (view: ScheduleView) => void }
    | { layout: 'stacked'; isInspectorRequired: boolean; shownInspectorId: string | undefined }
  );

export function ScheduleFilters(props: ScheduleFiltersProps) {
  const { inspectors, cities, inspectorId, cityId, onInspectorChange, onCityChange, onReset } =
    props;
  const layout = props.layout ?? 'row';
  const { t } = useTranslation('inspections');
  const cityPickerId = useId();
  const inspectorPickerId = useId();
  const isInspectorRequired = props.layout === 'stacked' && props.isInspectorRequired;
  const shownInspectorId = props.layout === 'stacked' ? props.shownInspectorId : undefined;
  const inspectorOptions = inspectors.map((inspector) => ({
    value: inspector.user_id,
    label: inspector.full_name ?? '',
  }));

  const fields = (
    <>
      <ScheduleFilterField
        label={t('schedule.toolbar.city')}
        htmlFor={cityPickerId}
        className={cityFieldVariants({ layout })}
      >
        <CityFilterSelect
          id={cityPickerId}
          cities={cities}
          value={cityId}
          onChange={onCityChange}
        />
      </ScheduleFilterField>
      <ScheduleFilterField
        label={t('schedule.toolbar.inspector')}
        htmlFor={inspectorPickerId}
        className={inspectorFieldVariants({ layout })}
      >
        <SearchSelect
          id={inspectorPickerId}
          value={isInspectorRequired ? (shownInspectorId ?? null) : (inspectorId ?? ALL)}
          options={
            isInspectorRequired
              ? inspectorOptions
              : [{ value: ALL, label: t('schedule.toolbar.allInspectors') }, ...inspectorOptions]
          }
          onChange={(value) => {
            onInspectorChange(value === ALL ? undefined : value);
          }}
          placeholder={t('schedule.toolbar.allInspectors')}
          searchPlaceholder={t('schedule.availability.search')}
          emptyText={t('schedule.availability.noMatch')}
        />
      </ScheduleFilterField>
    </>
  );
  const reset =
    cityId || inspectorId ? (
      <Button
        type="button"
        variant="ghost"
        size={layout === 'row' ? 'md' : 'sm'}
        className={resetVariants({ layout })}
        onClick={onReset}
      >
        <RotateCcwIcon aria-hidden />
        {t('schedule.resetFilters')}
      </Button>
    ) : null;

  if (props.layout === 'stacked') {
    return (
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">{fields}</div>
        {reset}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <ScheduleFilterField label={t('schedule.toolbar.view')}>
        <SegmentedControl
          options={SCHEDULE_VIEWS.map((option) => ({
            value: option,
            label: t(`schedule.toolbar.views.${option}`),
          }))}
          value={props.view}
          onChange={props.onViewChange}
          ariaLabel={t('schedule.toolbar.view')}
          size="control"
        />
      </ScheduleFilterField>
      {fields}
      {reset}
    </div>
  );
}
