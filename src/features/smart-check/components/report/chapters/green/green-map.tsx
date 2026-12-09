import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MapCanvasController, MapMarkerItem, MapOverlay } from '@/components/map/map-canvas';
import { AddressPin } from '@/components/report/address-pin';
import { ReportMap } from '@/components/report/report-map';
import { cn } from '@/lib/utils';
import {
  areasOf,
  framingBounds,
  isNearbyPark,
  parkBadgePlacement,
  parkExtent,
  parkFocusBounds,
  type BadgeSide,
  type GreenPark,
} from '../../../../green.utils';
import { addressLabel, reportCenter } from '../../../../report-map.utils';
import type { ReadyReport } from '../../../../report.types';

type GreenMapProps = {
  report: ReadyReport;
  parks: readonly GreenPark[];
  selectedId: string | null;
  overviewRequestId: number;
};

const BADGE_SIDE_CLASS: Record<BadgeSide, string> = {
  east: 'translate-x-[calc(50%+4px)]',
  west: '-translate-x-[calc(50%+4px)]',
};

export function GreenMap({ report, parks, selectedId, overviewRequestId }: GreenMapProps) {
  const { t } = useTranslation('smartCheck');
  const mapRef = useRef<MapCanvasController>(null);
  const center = reportCenter(report);
  const section = report.result.sections.green;
  const selected = parks.find((park) => park.id === selectedId);
  const isNearbySelected =
    section !== null && selected !== undefined && isNearbyPark(section, selected);

  const focusPark = useEffectEvent((parkId: string) => {
    const park = parks.find((item) => item.id === parkId);
    if (!section || !park) return;
    mapRef.current?.fitBounds(parkFocusBounds(parkExtent(section, park)));
  });
  const [isMapReady, setIsMapReady] = useState(false);
  useEffect(() => {
    if (isMapReady && selectedId !== null) {
      focusPark(selectedId);
    }
  }, [isMapReady, selectedId]);

  const areas = section
    ? areasOf(
        section,
        parks.map((park) => park.id),
      )
    : undefined;
  const bounds = framingBounds([center, ...parks.map((park) => park.center)], areas);
  const overlays: MapOverlay[] =
    section && areas
      ? [
          {
            id: 'green-areas',
            kind: 'fill',
            data: areas,
            colorToken: '--ps-leaf-300',
            opacity: 0.75,
            outlineWidth: 2,
            outlineColorToken: '--ps-leaf-800',
            outlineOpacity: 1,
            isVisible: true,
          },
          {
            id: 'green-selected',
            kind: 'fill',
            data: areasOf(section, selectedId === null ? [] : [selectedId]),
            colorToken: '--ps-leaf-800',
            opacity: 0.55,
            isVisible: selectedId !== null,
          },
        ]
      : [];

  const markers: MapMarkerItem[] = [
    ...parks.map((park, index) => {
      const placement =
        section && isNearbyPark(section, park)
          ? parkBadgePlacement(parkExtent(section, park), center)
          : undefined;
      return {
        id: park.id,
        position: placement?.position ?? park.center,
        anchor: 'center' as const,
        isRaised: park.id === selectedId,
        node: (
          <span
            aria-hidden="true"

            className={cn(
              'pointer-events-none grid size-6.5 place-items-center rounded-full border-2 border-card bg-report-green text-[13px] font-extrabold text-card shadow-report-label transition-opacity duration-(--duration-fast)',
              placement && BADGE_SIDE_CLASS[placement.side],
              selectedId !== null && park.id !== selectedId && 'opacity-30',
            )}
          >
            {index + 1}
          </span>
        ),
      };
    }),
    isNearbySelected
      ? {
          id: 'address',
          position: center,
          anchor: 'center',
          isRaised: true,
          node: (
            <span
              aria-hidden="true"

              className="pointer-events-none block size-3.5 rounded-full border-2 border-card bg-primary shadow-report-label"
            />
          ),
        }
      : {
          id: 'address',
          position: center,
          anchor: 'bottom',
          isRaised: true,
          node: <AddressPin label={addressLabel(report.address_text)} />,
        },
  ];

  return (
    <ReportMap
      ref={mapRef}
      label={t('report.chapters.green.map.label')}
      errorLabel={t('report.frame.hero.mapError')}
      center={center}
      zoom={15}
      bounds={bounds}
      boundsPadding={32}
      boundsRequestId={overviewRequestId}
      onViewportChange={() => {
        setIsMapReady(true);
      }}
      hasNavigationControl
      className="[&_.maplibregl-ctrl-group_button]:size-11!"
      overlays={overlays}
      markers={markers}
    />
  );
}
