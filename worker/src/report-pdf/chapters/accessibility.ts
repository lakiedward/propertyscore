import { decodePolyline6 } from '../../routing/polyline.ts';
import type { ChapterBuilder } from '../chapter.ts';
import {
  categoryEyebrow,
  chapter,
  chapterHead,
  chapterSources,
  footnote,
  iconTile,
  scoreCard,
  sourceDate,
} from '../components.ts';
import { displayMinutes, esc, reportFormat, labelFor } from '../format.ts';
import { DESTINATION_KINDS, TRANSIT_MODES } from '../labels.ts';
import {
  addressDot,
  addressMarker,
  collection,
  mapHtml,
  points,
  within,
  type MapMarker,
  type MapSpec,
} from '../maps.ts';
import type { ReportData, ReportLocale } from '../report-data.ts';
import { categoryTheme } from '../theme.ts';
import { reachScaleKey, reachShareDisplay, type ReachScaleKey } from '../../report/reach-share.ts';
import { percentileStanding } from '../../report/score-display.ts';

type Accessibility = NonNullable<ReportData['sections']['accessibility']>;
type Destination = Accessibility['destinations'][number];
type Reach = NonNullable<Extract<Accessibility, { status: 'scored' }>['reach']>;

const MAP_REACH_M = 4500;
const WALK_METRES_PER_MINUTE = 80;
const NEAR_DESTINATION_M = 100;
const PATH_METRES_PER_DEGREE = 111_320;
const DEFAULT_LINE = '#55607A';
const LIGHT_LINE_FROM = 150;
const REACH_BANDS = [
  { minutes: 15, color: '#7E5F00' },
  { minutes: 30, color: '#C9A227' },
  { minutes: 45, color: '#EBCF6E' },
];
const REACH_FALLBACK = '#F6E7B4';
const REACH_FILL_OPACITY = 0.55;
const REACH_LINE_OPACITY = 0.9;
const REACH_LABEL_SPACING = 0.11;
const REACH_FRAME_MARGIN = 0.15;
const REACH_PLACE_ORDER = ['suburb', 'quarter', 'neighbourhood'];
const METRES_PER_DEGREE = 111_195;

function kindOf(destination: Destination) {
  return DESTINATION_KINDS[destination.kind] ?? { icon: 'pin' as const, color: '#2F5164' };
}

function lineChip(destination: Destination): string {
  const colour = /^#?[0-9a-f]{6}$/i.test(destination.route?.colour ?? '')
    ? `#${(destination.route?.colour ?? '').replace('#', '')}`
    : DEFAULT_LINE;
  const value = Number.parseInt(colour.slice(1), 16);
  const brightness =
    ((value >> 16) * 299 + ((value >> 8) & 255) * 587 + (value & 255) * 114) / 1000;
  return `<span class="acl" style="--lc:${colour};color:${brightness > LIGHT_LINE_FROM ? '#2A2100' : '#fff'}">${esc(destination.route?.ref ?? '')}</span>`;
}

function walkPathMetres(destination: Destination): number | null {
  const metres = destination.path
    .filter((leg) => leg.mode === 'walk')
    .flatMap((leg) =>
      leg.coordinates.slice(1).map((point, index) => {
        const previous = leg.coordinates[index] ?? point;
        const dx =
          (point[0] - previous[0]) *
          PATH_METRES_PER_DEGREE *
          Math.cos((previous[1] * Math.PI) / 180);
        return Math.hypot(dx, (point[1] - previous[1]) * PATH_METRES_PER_DEGREE);
      }),
    )
    .reduce((total, step) => total + step, 0);
  return metres > 0 ? Math.round(metres) : null;
}

function tripDetail(locale: ReportLocale, destination: Destination): string {
  const { t, formatDistance, formatNumber, plural } = reportFormat(locale);
  if (destination.by_walking) {
    const routed = walkPathMetres(destination);
    const distance =
      routed === null
        ? t(
            'circa {0}',
            'about {0}',
            formatDistance((destination.walk ?? destination.minutes ?? 0) * WALK_METRES_PER_MINUTE),
          )
        : routed < NEAR_DESTINATION_M
          ? t('sub {0} m', 'under {0} m', formatNumber(NEAR_DESTINATION_M))
          : formatDistance(routed);
    return t(
      '{0} pe jos, mai repede decât cu transportul public',
      '{0} on foot, faster than taking public transport',
      esc(distance),
    );
  }
  const mode = labelFor(
    locale,
    TRANSIT_MODES,
    destination.route?.mode ?? '',
    t('transportul public', 'public transport'),
  );
  const changes =
    destination.transfers === null || destination.transfers === 0
      ? t('fără schimbare', 'no changes')
      : plural(destination.transfers, ['schimbare', 'change'], 'schimbări', [
          'de schimbări',
          'changes',
        ]);
  return destination.route?.ref
    ? t('{0} cu {1}, {2}', '{0} by {1}, {2}', lineChip(destination), esc(mode), esc(changes))
    : t('cu {0}, {1}', 'by {0}, {1}', esc(mode), esc(changes));
}

function tripLegs(locale: ReportLocale, destination: Destination): string {
  const { t } = reportFormat(locale);
  if (destination.by_walking) {
    return `<div class="legs acleg"><i class="w" style="flex:1">${t('{0} min pe jos', '{0} min on foot', String(displayMinutes(destination.minutes ?? 0)))}</i></div>`;
  }
  const legs = [
    { minutes: destination.walk, kind: 'w' },
    { minutes: destination.wait, kind: 't' },
    { minutes: destination.ride, kind: 'r' },
  ]
    .filter((leg): leg is { minutes: number; kind: string } => (leg.minutes ?? 0) > 0)
    .map(
      (leg) =>
        `<i class="${leg.kind}" style="flex:${String(leg.minutes)}">${String(Math.round(leg.minutes))}</i>`,
    );
  return `<div class="legs acleg" style="--c:${kindOf(destination).color}">${legs.join('')}</div>`;
}

function tripRow(locale: ReportLocale, destination: Destination): string {
  const kind = kindOf(destination);
  return `<div class="acr" style="--c:${kind.color}">${iconTile(kind.icon, kind.color, `color-mix(in srgb,${kind.color} 13%,#fff)`)}<span class="acr-t"><b>${esc(destination.label[locale])}</b><small>${tripDetail(locale, destination)}</small></span><span class="acr-b">${tripLegs(locale, destination)}</span><span class="acr-m"><b>${String(displayMinutes(destination.minutes ?? 0))}</b> min</span></div>`;
}

function unreachableRow(
  locale: ReportLocale,
  destination: Destination,
  maxMinutes: number | null,
): string {
  const { t } = reportFormat(locale);
  const kind = kindOf(destination);
  const carMinutes = destination.car_route
    ? Math.max(1, Math.round(destination.car_route.seconds / 60))
    : null;
  const detail =
    carMinutes === null
      ? t('Fără traseu calculat', 'No route calculated')
      : t('{0} min cu mașina', '{0} min by car', String(carMinutes));
  const note =
    maxMinutes === null
      ? t(
          'Fără timp calculat pe jos sau cu transportul public',
          'No time calculated on foot or by public transport',
        )
      : t(
          'Peste {0} min, pe jos sau cu transportul public',
          'Over {0} min, on foot or by public transport',
          String(maxMinutes),
        );
  const value = maxMinutes === null ? '–' : `${String(maxMinutes)}+`;
  return `<div class="acr off" style="--c:${kind.color}">${iconTile(kind.icon, kind.color, `color-mix(in srgb,${kind.color} 13%,#fff)`)}<span class="acr-t"><b>${esc(destination.label[locale])}</b><small>${esc(detail)}</small></span><span class="acr-b"><span class="acr-off">${esc(note)}</span></span><span class="acr-m"><b>${value}</b> min</span></div>`;
}

function carCard(
  report: ReportData,
  destinations: readonly Destination[],
  center: [number, number],
) {
  const { t, formatDistance, formatNumber } = reportFormat(report.locale);
  const title = t('Mașină personală', 'Private car');
  const routes = destinations
    .flatMap((destination) => {
      const route = destination.car_route;
      return route ? [{ destination, route, coordinates: decodePolyline6(route.polyline6) }] : [];
    })
    .sort((left, right) => left.route.seconds - right.route.seconds);
  if (routes.length === 0) {
    return {
      map: null,
      html: `<section class="acW-l"><h3>${title}</h3>${footnote(t('Nu sunt disponibile trasee cu mașina către locurile importante pentru acest raport.', 'Driving routes to key places are not available for this report.'))}</section>`,
    };
  }

  const minutesLabel = (seconds: number) => formatNumber(Math.max(1, Math.round(seconds / 60)));
  const map: MapSpec = {
    id: 'map-accessibility-car',
    center,
    fit: [center, ...routes.flatMap(({ coordinates }) => coordinates)],
    padding: 64,
    maxZoom: 16,
    layers: [
      ...routes.flatMap(({ destination, coordinates }) => {
        const data = collection([{ type: 'LineString', coordinates }]);
        return [
          { kind: 'line' as const, data, color: '#FFFFFF', width: 7 },
          { kind: 'line' as const, data, color: kindOf(destination).color, width: 4 },
        ];
      }),
      ...routes.map(({ destination, coordinates }) => ({
        kind: 'circle' as const,
        data: points([coordinates.at(-1) ?? destination.location]),
        color: kindOf(destination).color,
        radius: 4,
      })),
    ],
    markers: [addressDot(center)],
  };
  const rows = routes
    .map(({ destination, route }) => {
      const kind = kindOf(destination);
      return `<div class="acr" style="--c:${kind.color}">${iconTile(kind.icon, kind.color, `color-mix(in srgb,${kind.color} 13%,#fff)`)}<span class="acr-t"><b>${esc(destination.label[report.locale])}</b></span><span>${esc(formatDistance(route.meters))}</span><span class="acr-m"><b>${minutesLabel(route.seconds)}</b> min</span></div>`;
    })
    .join('');
  const note = t(
    'Sunt afișate doar traseele calculate pe drumuri din OpenStreetMap (Valhalla). Duratele nu includ traficul în timp real sau parcarea și nu influențează scorul.',
    'Only routes calculated on OpenStreetMap roads (Valhalla) are shown. Travel times do not include live traffic or parking and do not affect the score.',
  );
  const departure = t('Adresa de plecare: {0}', 'Departure address: {0}', report.addressText);
  return {
    map,
    html: `<section class="acW-l"><div class="ac-h"><div><h3>${title}</h3><p class="hint">${esc(departure)}</p></div></div>${mapHtml(report.locale, map)}<div class="acd">${rows}</div>${footnote(note)}</section>`,
  };
}

function reachColour(minutes: number): string {
  return REACH_BANDS.find((band) => minutes <= band.minutes)?.color ?? REACH_FALLBACK;
}

const REACH_PHRASES: Readonly<Record<ReachScaleKey, readonly [string, string]>> = {
  all: ['aproape tot orașul', 'almost the whole city'],
  twoThirds: ['peste două treimi din oraș', 'more than two thirds of the city'],
  half: ['aproape jumătate din oraș', 'almost half of the city'],
  third: ['peste o treime din oraș', 'more than a third of the city'],
  tenth: ['peste o zecime din oraș', 'more than a tenth of the city'],
  around: ['zona din jurul casei', 'the area around your home'],
};

function reachPhrase(locale: ReportLocale, reach: Reach): string {
  const { t } = reportFormat(locale);
  const [romanian, english] =
    REACH_PHRASES[
      reachScaleKey(reach.share_pct, reach.neighbourhoods_reached, reach.neighbourhoods_total)
    ];
  return t(romanian, english);
}

function reachShareHtml(locale: ReportLocale, sharePct: number): string {
  const { t, formatNumber } = reportFormat(locale);
  const share = reachShareDisplay(sharePct);
  const under = share.under ? `<span>${t('sub', 'under')}</span>` : '';
  return `${under}<b>${formatNumber(share.value, share.fractionDigits)}%</b>`;
}

function ringPositions(geometry: unknown): [number, number][] {
  const found: [number, number][] = [];
  const collect = (value: unknown): void => {
    if (!Array.isArray(value)) return;
    const items: unknown[] = value;
    const [first, second] = items;
    if (typeof first === 'number' && typeof second === 'number') found.push([first, second]);
    else items.forEach(collect);
  };
  collect((geometry as { coordinates?: unknown }).coordinates);
  return found;
}

function boundsOf(positions: readonly [number, number][]) {
  const longitudes = positions.map((position) => position[0]);
  const latitudes = positions.map((position) => position[1]);
  return {
    west: Math.min(...longitudes),
    east: Math.max(...longitudes),
    south: Math.min(...latitudes),
    north: Math.max(...latitudes),
  };
}

function widened(frame: [number, number][]): [number, number][] {
  if (frame.length === 0) return [];
  const box = boundsOf(frame);
  const east = ((box.east - box.west) * REACH_FRAME_MARGIN) / 2;
  const north = ((box.north - box.south) * REACH_FRAME_MARGIN) / 2;
  return [
    [box.west - east, box.south - north],
    [box.east + east, box.north + north],
  ];
}

function labelledPlaces(
  reach: Reach,
  frame: [number, number][],
  center: [number, number],
): Reach['neighbourhoods'] {
  if (frame.length === 0) return [];
  const box = boundsOf(frame);
  const latitude = ((box.north + box.south) / 2) * (Math.PI / 180);
  const toMetres = (position: [number, number]): [number, number] => [
    position[0] * METRES_PER_DEGREE * Math.cos(latitude),
    position[1] * METRES_PER_DEGREE,
  ];
  const [west, south] = toMetres([box.west, box.south]);
  const [east, north] = toMetres([box.east, box.north]);
  const spacing = Math.max(east - west, north - south) * REACH_LABEL_SPACING;
  const taken: [number, number][] = [toMetres(center)];
  const chosen: Reach['neighbourhoods'] = [];
  const rank = (place: Reach['neighbourhoods'][number]) => {
    const order = REACH_PLACE_ORDER.indexOf(place.place ?? '');
    return order < 0 ? REACH_PLACE_ORDER.length : order;
  };
  [...reach.neighbourhoods]
    .filter((place) => place.minutes !== null)
    .sort((left, right) => rank(left) - rank(right) || (left.minutes ?? 0) - (right.minutes ?? 0))
    .forEach((place) => {
      const at = toMetres(place.location);
      const inside = at[0] >= west && at[0] <= east && at[1] >= south && at[1] <= north;
      const crowded = taken.some(
        (other) => Math.hypot(other[0] - at[0], other[1] - at[1]) < spacing,
      );
      if (!inside || crowded) return;
      taken.push(at);
      chosen.push(place);
    });
  return chosen;
}

function reachCard(
  locale: ReportLocale,
  reach: Reach,
  center: [number, number],
): { html: string; map: MapSpec } {
  const { t } = reportFormat(locale);
  const shown = [...reach.isochrones].sort((left, right) => right.minutes - left.minutes);
  const outermost = shown[0];
  const frame = outermost ? ringPositions(outermost.geometry) : [];
  const view = widened(frame);
  const places = labelledPlaces(reach, view, center);
  const map: MapSpec = {
    id: 'map-reach',
    center,
    fit: [...view, ...places.map((place) => place.location), center],
    padding: 24,
    labels: false,
    layers: shown.flatMap((band) => {
      const data = collection([band.geometry]);
      const color = reachColour(band.minutes);
      return [
        { kind: 'fill' as const, data, color, opacity: REACH_FILL_OPACITY },
        { kind: 'line' as const, data, color, opacity: REACH_LINE_OPACITY, width: 1.5 },
      ];
    }),
    markers: [
      ...places.map((place): MapMarker => {
        const inside =
          place.minutes !== null && outermost !== undefined && place.minutes <= outermost.minutes;
        return {
          position: place.location,
          html: `<span class="acn-lb${inside ? ' on' : ''}"><b>${esc(place.name)}</b><i></i><small>${String(displayMinutes(place.minutes ?? 0))} min</small></span>`,
        };
      }),
      { position: center, html: '<span class="acn-me"><i></i></span>' },
    ],
  };
  const key = REACH_BANDS.map(
    (band, index) =>
      `<span><i style="background:${band.color}"></i>${index === 0 ? t('sub {0} min', 'under {0} min', String(band.minutes)) : `${String(REACH_BANDS[index - 1]?.minutes ?? 0)}–${String(band.minutes)} min`}</span>`,
  ).join('');
  const segment = REACH_BANDS.map(
    (band) =>
      `<span${band.minutes === reach.minutes ? ' class="on"' : ''}>${String(band.minutes)} min</span>`,
  ).join('');
  const neighbourhoodsLine =
    reach.neighbourhoods_total === 0
      ? ''
      : reach.neighbourhoods_reached === 0
        ? `<p class="acn-n">${t('Niciun cartier, plecând la 8 dimineața.', 'No neighbourhood, leaving at 8 am.')}</p>`
        : `<p class="acn-n"><b>${t('{0} din {1}', '{0} of {1}', String(reach.neighbourhoods_reached), String(reach.neighbourhoods_total))}</b>${t(' cartiere, plecând la 8 dimineața.', ' neighbourhoods, leaving at 8 am.')}</p>`;
  const html = `<section class="card ac acn acnA"><div class="ac-h"><div><div class="eyebrow">${t('Cât de departe ajungi', 'How far you can get')}</div><h3>${t('Orașul, în minute de la ușa ta', 'The city, in minutes from your door')}</h3></div><div class="seg acnseg">${segment}</div></div><div class="acnA-g"><div class="acnA-t"><div class="acn-big">${reachShareHtml(locale, reach.share_pct)}<span>${t('din oraș', 'of the city')}</span></div><p class="acn-s">${t('În ', 'In ')}<b>${t('{0} min', '{0} min', String(reach.minutes))}</b>${t(' ajungi în {0}, pe jos sau cu transportul public, cum e mai repede.', ' you reach {0}, on foot or by public transport, whichever is faster.', reachPhrase(locale, reach))}</p>${neighbourhoodsLine}<div class="acn-key">${key}</div></div><div class="acnA-m">${mapHtml(locale, map)}</div></div></section>`;
  return { html, map };
}

export const accessibilityChapter: ChapterBuilder = (report) => {
  const { t, plural } = reportFormat(report.locale);
  const summary = report.categories.accessibility;
  const section = report.sections.accessibility;
  const theme = categoryTheme(report.locale, 'accessibility');
  const center: [number, number] = [report.longitude, report.latitude];
  if (section?.status !== 'scored') {
    const head = chapterHead(report.locale, {
      eyebrow: categoryEyebrow(
        report.locale,
        'accessibility',
        section?.status === 'car_only' ? { ...summary, score: null } : summary,
      ),
      color: theme.color,
      title: t(
        'Datele despre transportul public nu sunt disponibile pentru această adresă',
        'Public transport data is not available for this address',
      ),
    });
    if (section?.status === 'car_only') {
      const car = carCard(report, section.destinations, center);
      return { html: chapter(head + car.html), maps: car.map ? [car.map] : [] };
    }
    return {
      html: chapter(
        head + scoreCard('accessibility', report) + chapterSources(report, ['accessibility']),
      ),
      maps: [],
    };
  }
  const stopCount = section.stops.length;
  const farthestStopMin = Math.max(
    1,
    Math.round(Math.max(0, ...section.stops.map((stop) => stop.walk_min))),
  );
  const stopWalk = t(
    '{0} pe jos',
    '{1} {2}-minute walk',
    plural(farthestStopMin, ['minut', 'minute'], 'minute', ['de minute', 'minutes']),
    /^(8|11$|18$)/u.test(String(farthestStopMin)) ? 'an' : 'a',
    String(farthestStopMin),
  );
  const lineCount = new Set(section.stops.flatMap((stop) => stop.routes)).size;
  const position = summary.percentile === null ? null : percentileStanding(summary.percentile);
  const better =
    position === null
      ? ''
      : position.kind === 'best'
        ? t(
            ' Transportul public de aici e printre cele mai bune din {0}.',
            ' Public transport here is among the best in {0}.',
            report.city.name,
          )
        : position.kind === 'worst'
          ? t(
              ' Transportul public de aici e printre cele mai slabe din {0}.',
              ' Public transport here is among the weakest in {0}.',
              report.city.name,
            )
          : summary.histogram_unit === 'built_area_pct'
            ? t(
                ' De aici ajungi cu transportul public mai ușor decât din {0}% din {1}.',
                ' Public transport is more convenient here than in {0}% of {1}.',
                String(position.percent),
                report.city.name,
              )
            : t(
                ' De aici ajungi cu transportul public mai ușor decât din {0}% din zonele din {1}.',
                ' Public transport is more convenient here than in {0}% of areas in {1}.',
                String(position.percent),
                report.city.name,
              );
  const head = chapterHead(report.locale, {
    eyebrow: categoryEyebrow(report.locale, 'accessibility', summary),
    color: theme.color,
    precision: theme.precision,
    title:
      stopCount === 0
        ? t(
            'Nicio stație de transport public lângă adresă',
            'No public transport stop near the address',
          )
        : t(
            '{0} la {1} și {2} care te duc în tot orașul',
            '{0} within {1} and {2} taking you across the city',
            plural(stopCount, ['stație', 'stop'], 'stații', ['de stații', 'stops']),
            stopWalk,
            plural(lineCount, ['linie', 'route'], 'linii', ['de linii', 'routes']),
          ),
    lead:
      summary.city_avg === null
        ? undefined
        : t(
            'Media orașului e {0}.{1}',
            'City average: {0}.{1}',
            String(Math.round(summary.city_avg)),
            better,
          ),
  });
  const reachable = section.destinations
    .filter((destination) => destination.minutes !== null)
    .sort((left, right) => (left.minutes ?? 0) - (right.minutes ?? 0));
  const map: MapSpec = {
    id: 'map-accessibility',
    center,
    fit: within(
      center,
      reachable.map((destination) => destination.location),
      MAP_REACH_M,
    ),
    padding: 64,
    layers: [
      ...reachable.flatMap((destination) =>
        destination.path.flatMap((leg) => {
          const data = collection([{ type: 'LineString', coordinates: leg.coordinates }]);
          const isWalk = leg.mode === 'walk';
          return [
            { kind: 'line' as const, data, color: '#FFFFFF', width: isWalk ? 5 : 7 },
            {
              kind: 'line' as const,
              data,
              color: kindOf(destination).color,
              width: isWalk ? 3 : 4,
              dotted: isWalk,
            },
          ];
        }),
      ),
      {
        kind: 'circle',
        data: points(section.stops.map((stop) => stop.location)),
        color: '#52685B',
        radius: 4,
      },
    ],
    markers: [
      ...reachable.map((destination): MapMarker => ({
        position: destination.location,
        html: `<span class="rp" style="--c:${kindOf(destination).color}"><b>${String(displayMinutes(destination.minutes ?? 0))} min</b></span>`,
        anchor: 'left',
        offset: [6, 0],
      })),
      addressMarker(center, report.addressText.split(',')[0]),
    ],
  };
  const mapOverlay = `<span class="mapchip" style="--c:#0F766E"><i></i>${t('Trasee transport', 'Public transport routes')}</span><div class="key"><b>${t('Pe hartă', 'On the map')}</b><span><i style="background:#103F32;border-radius:50%;width:10px;height:10px"></i>${t('Adresa', 'Address')}</span><span><i style="background:#0F766E;height:4px;border-radius:2px"></i>${t('Cu vehiculul', 'By public transport')}</span><span><i style="background:transparent;border-top:3px dotted #0F766E;height:0;border-radius:0"></i>${t('Pe jos', 'On foot')}</span><span><i style="background:#52685B;border-radius:50%;width:8px;height:8px"></i>${t('Stații din jur', 'Nearby stops')}</span></div>`;
  const legend = reachable
    .map(
      (destination) =>
        `<span style="--c:${kindOf(destination).color}"><i></i>${esc(destination.label[report.locale])} <b>${String(displayMinutes(destination.minutes ?? 0))} min</b></span>`,
    )
    .join('');
  const unrouted = reachable.filter((destination) => destination.path.length === 0).length;
  const routesNote =
    unrouted === 0
      ? t(
          'Traseele de pe hartă urmează străzile și liniile, de la adresă la destinație.',
          'Routes on the map follow streets and public transport lines from the address to the destination.',
        )
      : unrouted === reachable.length
        ? t(
            'Traseele pe străzi nu sunt disponibile pentru această adresă: harta arată doar destinațiile.',
            'Street routes are not available for this address: the map only shows destinations.',
          )
        : t(
            'Traseele de pe hartă urmează străzile și liniile. Unde traseul lipsește, apare doar destinația.',
            'Routes on the map follow streets and public transport lines. Where a route is missing, only the destination is shown.',
          );
  const timetableDate = sourceDate(report, 'gtfs');
  const schedule = timetableDate
    ? t(
        'Liniile, stațiile și orarul vin din datele de transport public (GTFS) pentru {0}, o zi lucrătoare.',
        'Routes, stops and timetables use public transport data (GTFS) for {0}, a weekday.',
        timetableDate,
      )
    : section.data_quality === 'gtfs'
      ? t(
          'Liniile, stațiile și orarul vin din datele de transport public (GTFS). Data orarului nu este disponibilă în raport.',
          'Routes, stops and timetables use public transport data (GTFS). No timetable date is available in the report.',
        )
      : t(
          'Liniile și stațiile vin din OpenStreetMap. Raportul nu a folosit orarul operatorului, iar timpul de așteptare este estimat.',
          'Routes and stops are from OpenStreetMap. The report did not use the operator timetable, and waiting times are estimated.',
        );
  const unreachable = section.destinations.filter(
    (destination) => destination.minutes === null && destination.car_route !== null,
  );
  const trips =
    reachable.length === 0 && unreachable.length === 0
      ? `<p class="hint">${t('Nu am putut calcula drumurile spre locurile importante.', 'We could not calculate journeys to key destinations.')}</p>`
      : `<div class="acd acp-l">${[
          ...reachable.map((destination) => tripRow(report.locale, destination)),
          ...unreachable.map((destination) =>
            unreachableRow(report.locale, destination, section.max_minutes),
          ),
        ].join('')}</div>`;
  const reach = section.reach ? reachCard(report.locale, section.reach, center) : null;
  const car = carCard(report, section.destinations, center);
  const body = `<section class="acW"><div class="acmap acW-m">${mapHtml(report.locale, map, mapOverlay)}<div class="rleg">${legend}</div></div><div class="acW-l"><div class="acp"><div class="ac-h"><div><h3>${t('Cât faci până acolo, dimineața la 8', 'How long it takes to get there at 8 am')}</h3></div><div class="legkey"><span><i style="background:#52685B"></i>${t('pe jos', 'on foot')}</span><span><i style="background:#C9A44A"></i>${t('așteptare', 'waiting')}</span><span><i style="background:#8A8F99"></i>${t('cu transportul public', 'on public transport')}</span></div></div>${trips}</div></div>${footnote(`${schedule} ${routesNote}`)}</section>`;
  return {
    html: chapter(
      `${head}${body}${car.html}<div class="sfB-rest">${scoreCard('accessibility', report)}${reach?.html ?? ''}${chapterSources(report, ['accessibility'])}</div>`,
    ),
    maps: [map, ...(car.map ? [car.map] : []), ...(reach ? [reach.map] : [])],
  };
};
