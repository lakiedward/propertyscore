import type { TFunction } from 'i18next';
import { Trans, useTranslation } from 'react-i18next';
import { ChapterSources } from '@/components/report/chapter-sources';
import { ReportChapterHead } from '@/components/report/report-chapter-head';
import { formatDate, formatNumber } from '@/i18n/format';
import {
  earthquakeCatalogue,
  earthquakeSpread,
  kmRange,
  listedVranceaEvents,
  roundedKm,
  strongestEarthquakes,
  vranceaSpan,
  type SeismicEarthquakes,
  type SeismicVrancea,
} from '../../../seismic.utils';
import type { ReportChapterProps } from '../report-chapter-props';
import { SeismicConclusion } from './seismic/seismic-conclusion';
import { SeismicMapBlock } from './seismic/seismic-map-block';
import { SeismicVranceaSection } from './seismic/seismic-vrancea-section';
import { SeismicScaleCard } from './seismic/seismic-scale-card';

const SEISMIC_TITLE_ID = 'report-chapter-seismic';
const DATE_FORMAT = { day: 'numeric', month: 'long', year: 'numeric' } as const;
const VRANCEA_HEADLINE_LEVELS = new Set(['high', 'very_high']);

function magnitude(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function vranceaHead(
  vrancea: SeismicVrancea,
  t: TFunction<'smartCheck'>,
): { title: string; lead: string } | null {
  const { strongest, latest } = vrancea;
  const spread = vranceaSpan(listedVranceaEvents(vrancea.events, latest));
  if (!spread) return null;
  const leadValues = {
    distance: kmRange(spread.distanceKm),
    floor: formatNumber(vrancea.min_magnitude),
    magnitude: magnitude(latest.magnitude),
    date: formatDate(latest.date, DATE_FORMAT),
  };
  return {
    title: t('report.chapters.seismic.headline.vrancea', {
      magnitude: magnitude(strongest.magnitude),
      year: strongest.date.slice(0, 4),
      km: roundedKm(strongest.distance_km),
    }),
    lead: spread.depthKm
      ? t('report.chapters.seismic.lead.vrancea', {
          ...leadValues,
          depth: kmRange(spread.depthKm),
        })
      : t('report.chapters.seismic.lead.vranceaNoDepth', leadValues),
  };
}

function catalogueSources(
  earthquakes: SeismicEarthquakes | null,
  t: TFunction<'smartCheck'>,
): string {
  if (!earthquakes) return '';
  const names =
    earthquakes.sources.length > 0
      ? earthquakes.sources.map((source) =>
          source.key
            ? t(`report.chapters.seismic.sourceNames.${source.key}`)
            : `${source.name}, ${source.license}`,
        )
      : [t(`report.chapters.seismic.catalogue.${earthquakeCatalogue(earthquakes)}`)];
  return ` · ${names.join(' · ')}`;
}

export function SeismicChapter({ report }: ReportChapterProps) {
  const { t } = useTranslation('smartCheck');
  const seismic = report.result.sections.seismic;
  const cityName = report.result.city.name;
  const eyebrow = t('report.chapters.seismic.eyebrow');

  if (!seismic) {
    return (
      <section aria-labelledby={SEISMIC_TITLE_ID} className="grid min-w-0 gap-4">
        <ReportChapterHead
          hue="context"
          titleId={SEISMIC_TITLE_ID}
          eyebrow={eyebrow}
          title={t('report.chapters.seismic.title')}
        />
        <p className="rounded-icon border border-border bg-card p-5 text-muted-foreground">
          {t('report.chapters.seismic.noData')}
        </p>
      </section>
    );
  }

  const earthquakes =
    seismic.earthquakes && seismic.earthquakes.events.length > 0 ? seismic.earthquakes : null;
  const { vrancea } = seismic;
  const biggest = earthquakes ? strongestEarthquakes(earthquakes, 1)[0] : undefined;
  const levelLabel = seismic.level
    ? t(`report.chapters.seismic.levels.${seismic.level}`, { defaultValue: seismic.level })
    : null;

  const isNear = earthquakes !== null && (seismic.level === 'low' || seismic.level === 'moderate');
  const spread = earthquakes ? earthquakeSpread(earthquakes) : null;
  const magnitudeText = biggest
    ? formatNumber(biggest.magnitude, { minimumFractionDigits: 1 })
    : '';

  let title = t('report.chapters.seismic.headline.withoutQuakes', {
    value: formatNumber(seismic.ag_g, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    level: levelLabel?.toLocaleLowerCase() ?? '',
  });
  let lead = t('report.chapters.seismic.lead.withoutQuakes', {
    code: seismic.code,
    city: cityName,
  });
  if (earthquakes && biggest && spread) {
    title = isNear
      ? t('report.chapters.seismic.headline.nearModerate')
      : t('report.chapters.seismic.headline.withQuakes', {
          magnitude: magnitudeText,
          year: biggest.date.slice(0, 4),
        });
    lead = isNear
      ? t('report.chapters.seismic.lead.nearModerate', {
          city: cityName,
          min: spread.minKm,
          max: spread.maxKm,
          floor: Math.floor(spread.maxMagnitude),
          magnitude: magnitudeText,
          year: biggest.date.slice(0, 4),
        })
      : t('report.chapters.seismic.lead.withQuakes', {
          count: earthquakes.events.length,
          since: earthquakes.since_year,
          min: formatNumber(earthquakes.min_magnitude, { minimumFractionDigits: 1 }),
          radius: formatNumber(earthquakes.radius_km),
          city: cityName,
        });
  }
  const vranceaCopy =
    vrancea && seismic.level && VRANCEA_HEADLINE_LEVELS.has(seismic.level)
      ? vranceaHead(vrancea, t)
      : null;
  if (vranceaCopy) {
    title = vranceaCopy.title;
    lead = vranceaCopy.lead;
  }

  return (
    <section aria-labelledby={SEISMIC_TITLE_ID} className="grid min-w-0 gap-4">
      <ReportChapterHead
        hue="context"
        titleId={SEISMIC_TITLE_ID}
        eyebrow={eyebrow}
        badge={t(`report.chapters.seismic.precision.${seismic.precision}`)}
        title={title}
        lead={lead}
      />
      {vrancea ? (
        <SeismicVranceaSection
          report={report}
          seismic={seismic}
          vrancea={vrancea}
          earthquakes={earthquakes}
        />
      ) : earthquakes ? (
        <SeismicMapBlock report={report} seismic={seismic} earthquakes={earthquakes} />
      ) : (
        <SeismicConclusion report={report} seismic={seismic} earthquakes={null} />
      )}
      <SeismicScaleCard seismic={seismic} citySlug={report.result.city.slug} cityName={cityName} />
      <ChapterSources title={t('report.chapters.seismic.sources.title')}>
        <p>
          <Trans
            t={t}
            i18nKey="report.chapters.seismic.sources.list"
            values={{ code: seismic.code, catalogue: catalogueSources(earthquakes, t) }}
            components={{ strong: <b /> }}
          />
        </p>
        <p>
          <Trans
            t={t}
            i18nKey="report.chapters.seismic.sources.weight"
            components={{ strong: <b /> }}
          />
        </p>
      </ChapterSources>
    </section>
  );
}
