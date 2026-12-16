import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { MapMarkerItem, MapOverlay } from '@/components/map/map-canvas';
import { AddressPin } from '@/components/report/address-pin';
import { ReportMap } from '@/components/report/report-map';
import { ringAround } from '@/components/report/report-map.utils';
import { formatNumber } from '@/i18n/format';
import { cn } from '@/lib/utils';
import { addressLabel, reportCenter } from '../../../../report-map.utils';
import type { ReadyReport } from '../../../../report.types';
import {
  LISTED_EARTHQUAKES,
  SEISMIC_COLOR,
  SEISMIC_COLOR_DARK,
  SEISMIC_MAP_PADDING,
  SEISMIC_MAP_RINGS_KM,
  boundsOf,
  drawOrder,
  listedVranceaEvents,
  ringTagPosition,
  seismicMapLayout,
  seismicMapQuakes,
  strongestEarthquakes,
  type AddressSide,
  type LabelSide,
  type SeismicEarthquakes,
  type SeismicVrancea,
} from '../../../../seismic.utils';

const LABEL_CLASSES: Record<LabelSide, string> = {
  right: 'left-full top-1/2 ml-0.75 -translate-y-1/2',
  left: 'right-full top-1/2 mr-0.75 -translate-y-1/2',
  top: 'bottom-full left-1/2 mb-0.5 -translate-x-1/2',
  bottom: 'top-full left-1/2 mt-0.5 -translate-x-1/2',
  'top-right': 'bottom-[calc(85%+2px)] left-[calc(85%+2px)]',
  'top-left': 'bottom-[calc(85%+2px)] right-[calc(85%+2px)]',
  'bottom-right': 'top-[calc(85%+2px)] left-[calc(85%+2px)]',
  'bottom-left': 'top-[calc(85%+2px)] right-[calc(85%+2px)]',
};

const ADDRESS_TAG_CLASSES: Record<Exclude<AddressSide, 'top'>, string> = {
  bottom: 'top-[calc(100%+4px)] left-1/2 -translate-x-1/2',
  right: 'top-1/2 left-[calc(100%+4px)] -translate-y-1/2',
  left: 'top-1/2 right-[calc(100%+4px)] -translate-y-1/2',
};

const HALO = '[text-shadow:0_0_2px_white,0_0_3px_white,0_0_4px_white]';

type QuakeCircleProps = {
  size: number;
  isStrong: boolean;
  label: string | null;
  side: LabelSide | null;
  description: string;
};

function QuakeCircle({ size, isStrong, label, side, description }: QuakeCircleProps) {
  return (
    <span
      role="img"
      aria-label={description}
      style={
        {
          width: size,
          height: size,
          '--seismic': SEISMIC_COLOR,
          '--seismic-dark': SEISMIC_COLOR_DARK,
        } as CSSProperties
      }
      className={cn(
        'pointer-events-none relative block rounded-full border',
        isStrong
          ? 'border-[1.5px] border-(--seismic-dark) bg-(--seismic)/55'
          : 'border-(--seismic)/45 bg-(--seismic)/22',
      )}
    >
      {label && side ? (
        <b
          aria-hidden="true"
          className={cn(
            'absolute text-[13px] leading-4 font-extrabold whitespace-nowrap text-(--seismic-dark) tabular-nums',
            HALO,
            LABEL_CLASSES[side],
          )}
        >
          {label}
        </b>
      ) : null}
    </span>
  );
}

function AddressMarker({ label, side }: { label: string; side: AddressSide }) {
  if (side === 'top') return <AddressPin label={label} />;
  return (
    <span aria-hidden="true" className="pointer-events-none relative block">
      <AddressPin />
      <span
        className={cn(
          'absolute rounded-full bg-primary px-2.25 py-0.75 text-meta font-extrabold whitespace-nowrap text-primary-foreground',
          ADDRESS_TAG_CLASSES[side],
        )}
      >
        {label}
      </span>
    </span>
  );
}

type SeismicVranceaMapProps = {
  report: ReadyReport;
  vrancea: SeismicVrancea;
  earthquakes: SeismicEarthquakes | null;
};

export function SeismicVranceaMap({ report, vrancea, earthquakes }: SeismicVranceaMapProps) {
  const { t } = useTranslation('smartCheck');
  const center = reportCenter(report);
  const address = addressLabel(report.address_text);
  const items = seismicMapQuakes({
    vrancea: vrancea.events,
    vranceaListed: listedVranceaEvents(vrancea.events, vrancea.latest),
    local: earthquakes?.events ?? [],
    localListed: earthquakes ? strongestEarthquakes(earthquakes, LISTED_EARTHQUAKES) : [],
  });
  const rings = earthquakes ? SEISMIC_MAP_RINGS_KM : [];
  const layout = seismicMapLayout(
    center,
    items.map((item) => item.quake),
    address,
    rings,
  );
  const overlays: MapOverlay[] = rings.map((km) => ({
    id: `seismic-ring-${String(km)}`,
    kind: 'line',
    colorToken: '--ps-amber-800',
    width: 1.1,
    dash: [2, 4],
    opacity: 0.55,
    isVisible: true,
    data: ringAround(center, km * 1000),
  }));
  const quakeMarkers: MapMarkerItem[] = drawOrder(items).flatMap((index) => {
    const item = items[index];
    if (!item) return [];
    return [
      {
        id: `quake-${String(index)}`,
        position: item.quake.location,
        anchor: 'center' as const,
        isRaised: item.quake.isStrong,
        node: (
          <QuakeCircle
            size={layout.sizes[index] ?? 6}
            isStrong={item.quake.isStrong}
            label={item.quake.label}
            side={layout.sides[index] ?? null}
            description={t('report.chapters.seismic.map.quakeYearLabel', {
              magnitude: formatNumber(item.event.magnitude, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              }),
              year: item.event.date.slice(0, 4),
            })}
          />
        ),
      },
    ];
  });
  const markers: MapMarkerItem[] = [
    ...quakeMarkers,
    ...layout.towns.map((town) => ({
      id: `town-${town.name}`,
      position: town.position,
      anchor: 'left' as const,
      node: (
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none flex -translate-x-0.75 items-center gap-1 text-[12.5px] font-semibold whitespace-nowrap text-foreground/85',
            HALO,
          )}
        >
          <i className="size-1.5 flex-none rounded-full bg-foreground/70" />
          {town.name}
        </span>
      ),
    })),
    ...rings.map((km) => ({
      id: `seismic-ring-label-${String(km)}`,
      position: ringTagPosition(center, km),
      anchor: 'left' as const,
      node: (
        <span
          aria-hidden="true"
          className={cn('pointer-events-none text-[11.5px] font-bold text-(--ps-amber-800)', HALO)}
        >
          {t('report.chapters.seismic.map.ring', { km })}
        </span>
      ),
    })),
    {
      id: 'address',
      position: center,
      anchor: 'bottom',
      isRaised: true,
      node: <AddressMarker label={address} side={layout.addressSide} />,
    },
  ];

  return (
    <ReportMap
      label={t('report.chapters.seismic.vrancea.mapLabel')}
      errorLabel={t('report.frame.hero.mapError')}
      center={center}
      zoom={7}
      bounds={boundsOf(layout.fit)}
      boundsPadding={SEISMIC_MAP_PADDING}
      hasNavigationControl
      hasLabels
      markers={markers}
      overlays={overlays}
    />
  );
}
