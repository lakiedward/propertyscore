import { InfoIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDate, formatNumber } from '@/i18n/format';
import type { ReadyReport } from '../../../../report.types';
import {
  LISTED_EARTHQUAKES,
  earthquakeCatalogue,
  strongestEarthquakes,
  type SeismicEarthquakes,
  type SeismicVrancea,
} from '../../../../seismic.utils';
import { SeismicConclusion } from './seismic-conclusion';
import { SeismicList } from './seismic-list';
import { SeismicVranceaList } from './seismic-vrancea-list';
import { SeismicVranceaMap } from './seismic-vrancea-map';

const DATE_FORMAT = { day: 'numeric', month: 'long', year: 'numeric' } as const;

type Seismic = NonNullable<ReadyReport['result']['sections']['seismic']>;

function SourceNote({ children }: { children: string }) {
  return (
    <p className="flex gap-2 text-[12.5px] leading-[1.45] text-muted-foreground">
      <InfoIcon aria-hidden className="mt-0.5 size-3.75 flex-none" />
      <span>{children}</span>
    </p>
  );
}

type SeismicVranceaSectionProps = {
  report: ReadyReport;
  seismic: Seismic;
  vrancea: SeismicVrancea;
  earthquakes: SeismicEarthquakes | null;
};

export function SeismicVranceaSection({
  report,
  seismic,
  vrancea,
  earthquakes,
}: SeismicVranceaSectionProps) {
  const { t } = useTranslation('smartCheck');
  const retrieved = (date: string | null) =>
    date ? t('report.chapters.seismic.retrieved', { date: formatDate(date, DATE_FORMAT) }) : '';

  return (
    <div className="grid min-w-0 gap-4">
      <section
        aria-label={t('report.chapters.seismic.vrancea.mapLabel')}
        className="grid min-w-0 overflow-hidden rounded-icon border border-border bg-card w1059:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"
      >
        <div className="relative h-[520px] min-w-0 bg-report-map-land w560:h-[560px] w1059:h-auto w1059:min-h-[680px]">
          <SeismicVranceaMap report={report} vrancea={vrancea} earthquakes={earthquakes} />
        </div>
        <aside className="min-w-0 px-3.5 py-4.5 w560:p-6">
          <SeismicVranceaList vrancea={vrancea} />
          {earthquakes ? (
            <SeismicList
              events={strongestEarthquakes(earthquakes, LISTED_EARTHQUAKES)}
              since={earthquakes.since_year}
              radiusKm={earthquakes.radius_km}
              isNearby
            />
          ) : null}
          <SeismicConclusion report={report} seismic={seismic} earthquakes={earthquakes} />
        </aside>
      </section>
      <div className="grid gap-1.5">
        {earthquakes ? (
          <SourceNote>
            {t('report.chapters.seismic.source', {
              catalogue: t(`report.chapters.seismic.catalogue.${earthquakeCatalogue(earthquakes)}`),
              since: earthquakes.since_year,
              min: formatNumber(earthquakes.min_magnitude, { minimumFractionDigits: 1 }),
              retrieved: retrieved(earthquakes.retrieved_on),
            })}
          </SourceNote>
        ) : null}
        <SourceNote>
          {t('report.chapters.seismic.vrancea.source', {
            since: vrancea.since_year,
            min: formatNumber(vrancea.min_magnitude),
            depth: formatNumber(vrancea.min_depth_km),
            retrieved: retrieved(vrancea.retrieved_on),
          })}
        </SourceNote>
      </div>
    </div>
  );
}
