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
import { heatRaster } from '../heat-grid.ts';
import { esc, walkMinutes, reportFormat, labelFor } from '../format.ts';
import { icon, type IconName } from '../icons.ts';
import { HEALTH_LAYERS, safetyType } from '../labels.ts';
import { addressMarker, mapHtml, around, type MapSpec } from '../maps.ts';
import type { ReportData, ReportLocale } from '../report-data.ts';
import { CATEGORY_THEME, categoryTheme, SAFETY_HEAT_OPACITY, SAFETY_HEAT_RAMP } from '../theme.ts';

type Safety = NonNullable<ReportData['sections']['safety']>;
type Moment = Safety['address']['day'];
type WaterfallRow = {
  type: string;
  points: number;
  count?: number;
  nearest_m?: number | null;
};
type HelpRow = {
  icon: IconName;
  color: string;
  title: string;
  name: string | null;
  metres: number | null;
  value: string;
  detail: string;
};

const MAP_REACH_M = 650;
const HEAT_HALF_WIDTH_M = 1900;
const HEAT_HALF_HEIGHT_M = 1200;
const HEAT_STEP_M = 25;
const WALKABLE_M = 1500;
const BAR_HEADROOM = 1.08;
const HELP_LANDMARKS = ['nonstop', 'police', 'fire_station'];
const HELP_LAYERS: Record<string, { icon: IconName; color: string }> = {
  h5: { icon: 'pill', color: '#0F766E' },
  h4: { icon: 'heart', color: '#B4235A' },
};

function contributionRow(locale: ReportLocale, item: WaterfallRow): string {
  const { t, formatDistance, formatNumber } = reportFormat(locale);
  const type = safetyType(locale, item.type);
  const labels: Record<string, string> = {
    night_offset: t('Ajustare pentru noapte', 'Night-time adjustment'),
    far_types: t('Elemente îndepărtate', 'Distant features'),
    limit: t('Limită de scor', 'Score limit'),
  };
  const nearest =
    item.nearest_m == null
      ? ''
      : t(' · cel mai aproape la {0}', ' · closest at {0}', formatDistance(item.nearest_m));
  const detail =
    item.count === undefined
      ? ''
      : `<small>${t('{0} în jur{1}', '{0} nearby{1}', formatNumber(item.count), nearest)}</small>`;
  const points = Math.round(item.points);
  return `<div class="sfrow${points < 0 ? ' neg' : ''}" style="--c:${type.color}"><span class="sfi" style="--c:${type.color}">${icon(type.icon)}</span><span class="tx"><b>${esc(Object.hasOwn(labels, item.type) ? (labels[item.type] ?? type.label) : type.label)}</b>${detail}</span><span class="p">${points < 0 ? '−' : '+'}${String(Math.abs(points))}</span></div>`;
}

function farTypes(
  locale: ReportLocale,
  safety: Safety,
  moment: Moment,
  hasCombinedEffect: boolean,
): string {
  const { t, formatDistance } = reportFormat(locale);
  const far = moment.far_types.map((type) => {
    const nearest = safety.landmarks
      .filter((landmark) => landmark.type === type)
      .sort((left, right) => left.distance_m - right.distance_m)[0];
    const label = safetyType(locale, type).label.toLowerCase();
    return nearest ? `${label} (${formatDistance(nearest.distance_m)})` : label;
  });
  if (far.length === 0) return '';
  const title = hasCombinedEffect
    ? t('Elemente îndepărtate:', 'Distant features:')
    : t('Prea departe ca să conteze:', 'Too far away to count:');
  const list = esc(far.join(', '));
  const detail = hasCombinedEffect
    ? t(
        ' {0}. Efectul lor apare cumulat în cascadă.',
        ' {0}. Their combined effect is shown in the breakdown.',
        list,
      )
    : t(
        ' {0}. Le arătăm pe hartă, dar nu schimbă scorul.',
        ' {0}. We show them on the map, but they do not affect the score.',
        list,
      );
  return `<p class="sffar">${icon('info')}<span><b>${title}</b>${detail}</span></p>`;
}

function waterfall(locale: ReportLocale, safety: Safety, when: 'day' | 'night'): string {
  const { t } = reportFormat(locale);
  const moment = safety.address[when];
  const whenLabel = when === 'day' ? t('ziua', 'by day') : t('noaptea', 'at night');
  const start = Math.round(safety.address.start);
  const rows: WaterfallRow[] =
    safety.schema_version === 2
      ? safety.address[when].waterfall
          .filter((step) => step.key !== 'start')
          .map(({ key, points }) => ({
            ...moment.contributions.find(({ type }) => type === key),
            type: key,
            points,
          }))
      : moment.contributions;
  const counted = rows.filter((item) => Math.round(item.points) !== 0);
  const raises = counted.filter((item) => item.points > 0);
  const lowers = counted.filter((item) => item.points < 0);
  if (safety.schema_version === 2) {
    raises.sort((left, right) => right.points - left.points);
    lowers.sort((left, right) => left.points - right.points);
  }
  const up = raises.reduce((sum, item) => sum + Math.round(item.points), 0);
  const down = lowers.reduce((sum, item) => sum - Math.round(item.points), 0);
  const score = safety.schema_version === 2 ? start + up - down : Math.round(moment.score);
  const displayed =
    safety.schema_version === 2 ? safety[when === 'day' ? 'address_day' : 'address_night'] : score;
  const isScaled = safety.schema_version === 2 && safety.scale_adjustment !== undefined;
  const stretchPoints =
    safety.schema_version === 2 ? Math.round(safety.scale_adjustment?.[when] ?? 0) : 0;
  const scale = stretchPoints === 0 ? null : stretchPoints;
  const smoothed = displayed - stretchPoints;
  const difference = smoothed - score;
  const signed = (value: number) => `${value < 0 ? '−' : '+'} ${String(Math.abs(value))}`;
  const neighbours =
    safety.schema_version === 2
      ? `<p class="sfeq"><b>${t('Ajustare după vecini', 'Neighbourhood adjustment')}</b> ${String(score)} ${signed(difference)} = <b>${String(smoothed)}</b></p>`
      : '';
  const stretch =
    scale === null
      ? ''
      : `<p class="sfeq"><b>${t('Întindere pe scara națională', 'National scale adjustment')}</b> ${String(smoothed)} ${signed(scale)} = <b>${String(displayed)}</b></p>`;
  const adjustment = neighbours + stretch;
  const kept = Math.max(0, (isScaled ? displayed : score) - start);
  const lost = Math.min(down, Math.max(0, 100 - start - kept));
  const color = CATEGORY_THEME.safety.color;
  const bar = `<div class="sfwf"><i style="flex:${String(start)};background:#D9DDC9"></i><i style="flex:${String(kept)};background:${color}"></i><i class="lost" style="flex:${String(lost)}"></i><i style="flex:${String(Math.max(0, 100 - start - kept - lost))};background:transparent"></i></div>`;
  const equation = `<p class="sfeq"><b>${String(start)}</b>${t(' punct de pornire ', ' starting score ')}<b class="u">+${String(up)}</b>${t(' ce ridică ', ' increases ')}<b class="d">−${String(down)}</b>${t(' ce coboară = ', ' decreases = ')}<b>${String(score)}</b></p>`;
  const column = (title: string, tone: string, items: readonly WaterfallRow[]) =>
    `<div><div class="sfh ${tone}">${icon('up')}${title}</div>${items.length === 0 ? `<p class="sfsrc">${t('Nimic din jur.', 'Nothing nearby.')}</p>` : items.map((item) => contributionRow(locale, item)).join('')}</div>`;
  const hasCombinedEffect =
    safety.schema_version === 2 && counted.some(({ type }) => type === 'far_types');
  return `<div class="sfwfc"><h3>${t('De ce are adresa {0} {1}', 'Why the address scores {0} {1}', String(displayed), whenLabel)}</h3>${bar}${equation}<div class="sfcols">${column(t('Ce ridică scorul', 'What raises the score'), 'u', raises)}${column(t('Ce coboară scorul', 'What lowers the score'), 'd', lowers)}</div>${adjustment}${farTypes(locale, safety, moment, hasCombinedEffect)}</div>`;
}

function heatLayers(safety: Safety, center: [number, number]): MapSpec['layers'] {
  if (!safety.heat || safety.heat.cells.length === 0) return [];
  const raster = heatRaster(
    safety.heat.cells.map(([longitude, latitude, day]) => [longitude, latitude, day] as const),
    {
      center,
      halfWidthM: HEAT_HALF_WIDTH_M,
      halfHeightM: HEAT_HALF_HEIGHT_M,
      stepM: HEAT_STEP_M,
      cellSizeM: safety.heat.cell_size_m,
      ramp: SAFETY_HEAT_RAMP,
      opacity: SAFETY_HEAT_OPACITY,
    },
  );
  return [{ kind: 'image', ...raster }];
}

function heatGradient(): string {
  const first = SAFETY_HEAT_RAMP[0][0];
  const span = (SAFETY_HEAT_RAMP.at(-1)?.[0] ?? 100) - first;
  const stops = SAFETY_HEAT_RAMP.map(
    ([score, [red, green, blue]]) =>
      `rgb(${String(red)},${String(green)},${String(blue)}) ${String(Math.round(((score - first) / span) * 100))}%`,
  );
  return `linear-gradient(90deg,${stops.join(',')})`;
}

function heatLegend(locale: ReportLocale): string {
  const { t } = reportFormat(locale);
  return `<span class="sfleg-t"><b>${t('Hartă termică', 'Heat map')}</b><span>${t('mai puțin sigur', 'less safe')}</span><i class="sframp" style="--ramp:${heatGradient()}"></i><span>${t('mai sigur', 'safer')}</span></span>`;
}

function helpRows(report: ReportData, safety: Safety): HelpRow[] {
  const { t, formatDistance, formatMinutes } = reportFormat(report.locale);
  const landmarks = HELP_LANDMARKS.flatMap((type) => {
    const nearest = safety.landmarks
      .filter((landmark) => landmark.type === type)
      .sort((left, right) => left.distance_m - right.distance_m)[0];
    if (!nearest) return [];
    const meta = safetyType(report.locale, type);
    const walkable = nearest.distance_m <= WALKABLE_M;
    return [
      {
        icon: meta.icon,
        color: meta.color,
        title: type === 'nonstop' ? t('Magazin non-stop', '24-hour shop') : meta.label,
        name: nearest.name,
        metres: nearest.distance_m,
        value: formatDistance(nearest.distance_m),
        detail: walkable
          ? t('{0} pe jos', '{0} on foot', formatMinutes(walkMinutes(nearest.distance_m)))
          : t('cu mașina', 'by car'),
      },
    ];
  });
  const medical = (report.sections.health?.layers ?? []).flatMap((layer) => {
    const meta = HELP_LAYERS[layer.key];
    if (!meta || layer.minutes === null) return [];
    return [
      {
        icon: meta.icon,
        color: meta.color,
        title: labelFor(report.locale, HEALTH_LAYERS, layer.key),
        name: layer.place?.name ?? null,
        metres: null,
        value: formatMinutes(layer.minutes),
        detail: layer.mode === 'car' ? t('cu mașina', 'by car') : t('pe jos', 'on foot'),
      },
    ];
  });
  return [...landmarks, ...medical];
}

function helpCard(locale: ReportLocale, rows: readonly HelpRow[]): string {
  const { t } = reportFormat(locale);
  if (rows.length === 0) return '';
  const longest = Math.max(...rows.map((row) => row.metres ?? 0), 1) * BAR_HEADROOM;
  const items = rows
    .map((row) => {
      const bar =
        row.metres === null
          ? '<span class="xs1-b none"></span>'
          : `<span class="xs1-b"><i style="width:${Math.max(2, (row.metres / longest) * 100).toFixed(1)}%"></i></span>`;
      return `<li class="xs1-r" style="--c:${row.color}"><span class="xs1-i">${icon(row.icon)}</span><span class="xs1-t"><b>${esc(row.title)}</b><small>${esc(row.name ?? '')}</small></span>${bar}<span class="xs1-d"><b>${esc(row.value)}</b><small>${esc(row.detail)}</small></span></li>`;
    })
    .join('');
  return `<section class="card xs xs1"><div class="xs-h"><div><div class="eyebrow">${t('Dacă ai nevoie de ajutor', 'If you need help')}</div><h3>${t('Cât de departe e ajutorul', 'How far away is help?')}</h3></div><span class="xs1-112">${icon('phone')}<span>${t('Urgențe ', 'Emergencies ')}<b>112</b></span></span></div><ol class="xs1-l">${items}</ol></section>`;
}

export const safetyChapter: ChapterBuilder = (report) => {
  const { t } = reportFormat(report.locale);
  const summary = report.categories.safety;
  const safety = report.sections.safety;
  const displayed = safety && {
    day: Math.round(safety.schema_version === 2 ? safety.address_day : safety.day),
    night: Math.round(safety.schema_version === 2 ? safety.address_night : safety.night),
  };
  const theme = categoryTheme(report.locale, 'safety');
  const head = chapterHead(report.locale, {
    eyebrow: categoryEyebrow(report.locale, 'safety', summary),
    color: theme.color,
    precision: theme.precision,
    title: t(
      'Lumină, magazine deschise și lume pe stradă în jurul adresei',
      'Lighting, open shops and people on the street around the address',
    ),
    lead: displayed
      ? t(
          'Ziua adresa are {0}, noaptea {1}. Mai jos e fiecare element din jur pe care l-am luat în calcul: felinare, magazine, non-stop, poliție, pompieri, baruri, parcuri, pasaje.',
          'The address scores {0} by day and {1} at night. Below are the features we considered: street lights, shops, 24-hour shops, police, fire stations, bars, parks and underpasses.',
          String(displayed.day),
          String(displayed.night),
        )
      : undefined,
  });
  if (!safety || !displayed) {
    return {
      html: chapter(head + scoreCard('safety', report) + chapterSources(report, ['safety'])),
      maps: [],
    };
  }
  const center: [number, number] = [report.longitude, report.latitude];
  const shown = [...new Set(safety.landmarks.map((landmark) => landmark.type))];
  const map: MapSpec = {
    id: 'map-safety',
    center,
    fit: around(center, MAP_REACH_M),
    padding: 0,
    layers: heatLayers(safety, center),
    markers: [
      ...safety.landmarks.map((landmark) => {
        const type = safetyType(report.locale, landmark.type);
        return {
          position: landmark.location,
          html: iconTile(type.icon, type.color, '#fff', 'sfmk'),
        };
      }),
      addressMarker(center, report.addressText.split(',')[0]),
    ],
  };
  const moments = `<div class="seg sfseg"><span class="on">${t('{0}Ziua ', '{0}Day ', icon('sun'))}<b>${String(displayed.day)}</b></span><span>${t('{0}Noaptea ', '{0}Night ', icon('moon'))}<b>${String(displayed.night)}</b></span></div>`;
  const hasHeat = (safety.heat?.cells.length ?? 0) > 0;
  const heatChip = hasHeat
    ? `<span class="sfc sfc-h"><i class="sframp sm" style="--ramp:${heatGradient()}"></i>${t('Hartă termică', 'Heat map')}</span>`
    : '';
  const typeChips = shown
    .map((key) => {
      const type = safetyType(report.locale, key);
      return `<span class="sfc" style="--c:${type.color}"><span class="sfci">${icon(type.icon)}</span>${esc(type.label)}</span>`;
    })
    .join('');
  const chips = heatChip + typeChips;
  const legend = chips
    ? `<div class="sfov-leg">${hasHeat ? `<div class="sfleg">${heatLegend(report.locale)}</div>` : ''}<div class="sfchips">${chips}</div></div>`
    : '';
  const osm = sourceDate(report, 'osm');
  const body = `<section class="sfW"><div class="sfmap sfW-m">${mapHtml(report.locale, map, `<div class="sfov-top">${moments}</div>${legend}`)}</div><div class="sfW-wf">${waterfall(report.locale, safety, 'day')}${waterfall(report.locale, safety, 'night')}</div>${footnote(t('Elementele de pe hartă sunt din OpenStreetMap{0}.', 'The features on the map are from OpenStreetMap{0}.', osm ? t(' (extras din {0})', ' (extracted on {0})', osm) : ''))}</section>`;
  return {
    html: chapter(
      `${head}${body}<div class="sfB-rest">${scoreCard('safety', report)}${helpCard(report.locale, helpRows(report, safety))}${chapterSources(report, ['safety'])}</div>`,
      'sfBch',
    ),
    maps: [map],
  };
};
