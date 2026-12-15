import {
  cityPosition,
  histogramPinLayout,
  lowerShare,
  percentileStanding,
  scoreContributions,
} from '../../report/score-display.ts';
import { isFlatDistribution, zoneStanding } from '../../report/zone-distribution.ts';
import { CATEGORY_KEYS, type CategoryKey } from '../../scoring/categories.ts';
import { SCORE_BANDS, scoreBand } from '../bands.ts';
import type { ChapterOutput } from '../chapter.ts';
import { categoryTile } from '../components.ts';
import { esc, escKeepingRangesTogether, reportFormat, localize, type Copy } from '../format.ts';
import { icon, logo } from '../icons.ts';
import { CATEGORY_GROUPS } from '../labels.ts';
import { addressMarker, around, mapHtml, ring, type MapSpec } from '../maps.ts';
import type { CategorySummary, ReportData, ReportLocale } from '../report-data.ts';
import { CATEGORY_THEME, categoryTheme } from '../theme.ts';
import { nearbyPark, type NearbyPark } from './green.ts';

type Scored = { key: CategoryKey; score: number; average: number; summary: CategorySummary };

const HIGHLIGHTS = 3;
const WEAK_POINT_BELOW = 55;
const GOOD_FROM_PERCENT = 50;
const WATCH_BELOW_SCORE = 85;
const TOP_FROM_PERCENT = 90;
const BOTTOM_BELOW_PERCENT = 10;
const NEAR_RING_M = 500;
const RING_CIRCUMFERENCE = 345.58;
const HISTOGRAM = { width: 640, height: 190, top: 34 };
const STACK_LABEL_FROM = 6;
const PIN = { width: 88, height: 24 };
const AVERAGE_LABEL_SPACE = 150;
// The score card floats over the top-left of the hero map; the top padding moves the
// address pin and its label below the card, clear of it by at least 12 px.
const HERO_MAP_PADDING = { top: 170, right: 10, bottom: 6, left: 10 };

export const WEAK_POINT_LABELS = {
  safety: ['siguranța', 'safety'],
  accessibility: ['transportul public', 'public transport'],
  fifteen_minute: ['locurile la 15 minute pe jos', 'places within a 15-minute walk'],
  green: ['spațiile verzi', 'green space'],
  noise: ['zgomotul', 'noise'],
  air: ['aerul', 'air'],
  industry: ['industria din jur', 'nearby industry'],
  education: ['școlile', 'schools'],
  health: ['serviciile de sănătate', 'health services'],
} as const satisfies Record<CategoryKey, Copy>;

function scoredCategories(report: ReportData): Scored[] {
  return CATEGORY_KEYS.flatMap((key) => {
    const summary = report.categories[key];
    if (summary.score === null) return [];
    const score = Math.round(summary.score);
    return [{ key, score, average: Math.round(summary.city_avg ?? score), summary }];
  });
}

function contributions(scored: readonly Scored[], areaScore: number) {
  return scoreContributions(
    scored.map((item) => ({ key: item.key, score: item.score, weight: item.summary.weight })),
    areaScore,
  );
}

function zonePosition(report: ReportData): string {
  const { t } = reportFormat(report.locale);
  const { percentile } = report.zone;
  const city = report.city.name;
  if (percentile === null) return t('Zona adresei, în {0}', 'Area around the address in {0}', city);
  if (percentile >= 90)
    return t('Una dintre cele mai bune zone din {0}', 'One of the best-scoring areas in {0}', city);
  if (percentile >= 60)
    return t('O zonă mai bună decât majoritatea din {0}', 'An area better than most of {0}', city);
  if (percentile >= 40) return t('O zonă de mijloc pentru {0}', 'A mid-ranking area in {0}', city);
  return t('O zonă mai slabă decât majoritatea din {0}', 'An area weaker than most of {0}', city);
}

type Ranked = { item: Scored; percent: number };

function ranked(scored: readonly Scored[]): Ranked[] {
  return scored.flatMap((item) =>
    item.summary.percentile === null || isFlatDistribution(item.summary)
      ? []
      : [{ item, percent: Math.round(item.summary.percentile) }],
  );
}

function highlightGroups(scored: readonly Scored[]): { good: Scored[]; watch: Scored[] } {
  const candidates = ranked(scored);
  return {
    good: candidates
      .filter(({ percent }) => percent >= GOOD_FROM_PERCENT)
      .sort(
        (left, right) =>
          right.percent - left.percent ||
          right.item.score - left.item.score ||
          right.item.summary.weight - left.item.summary.weight,
      )
      .slice(0, HIGHLIGHTS)
      .map(({ item }) => item),
    watch: candidates
      .filter(({ percent, item }) => percent < GOOD_FROM_PERCENT && item.score < WATCH_BELOW_SCORE)
      .sort((left, right) => left.percent - right.percent || left.item.score - right.item.score)
      .slice(0, HIGHLIGHTS)
      .map(({ item }) => item),
  };
}

function weakest(scored: readonly Scored[]): Scored | undefined {
  const lowest = [...scored].sort((left, right) => left.score - right.score)[0];
  return lowest && lowest.score < WEAK_POINT_BELOW ? lowest : undefined;
}

function weakPoint(
  scored: readonly Scored[],
  park: NearbyPark | undefined,
): { weak: Scored | undefined; isGreenExcused: boolean } {
  if (!park) return { weak: weakest(scored), isGreenExcused: false };
  return {
    weak: weakest(scored.filter((item) => item.key !== 'green')),
    isGreenExcused: weakest(scored)?.key === 'green',
  };
}

function greenNearPark(locale: ReportLocale, park: NearbyPark): string {
  const { t } = reportFormat(locale);
  return park.isEstimated
    ? t(
        'În zonă e puțin verde în total, dar ai {0} la circa {1} min pe jos.',
        'There is little green space in the area overall, but {0} is about {1} min away on foot.',
        park.name,
        String(park.minutes),
      )
    : t(
        'În zonă e puțin verde în total, dar ai {0} la {1} min pe jos.',
        'There is little green space in the area overall, but {0} is {1} min away on foot.',
        park.name,
        String(park.minutes),
      );
}

function heroLead(
  locale: ReportLocale,
  scored: readonly Scored[],
  park: NearbyPark | undefined,
): string {
  const { t, lowerFirst } = reportFormat(locale);
  if (scored.length === 0) {
    return t(
      'Nu avem suficiente date pentru a calcula scorurile acestei adrese.',
      'There is not enough data to calculate scores for this address.',
    );
  }
  const { weak, isGreenExcused } = weakPoint(scored, park);
  const strong = highlightGroups(scored)
    .good.filter((item) => item.key !== weak?.key && !(isGreenExcused && item.key === 'green'))
    .slice(0, 2)
    .map((item) => lowerFirst(categoryTheme(locale, item.key).name));
  const lead = strong.length
    ? t(
        'Zona stă cel mai bine la {0}.',
        "The area's strongest scores are in {0}.",
        strong.join(t(' și ', ' and ')),
      )
    : t(
        'Scorurile descriu zona din jurul adresei.',
        'The scores describe the area around the address.',
      );
  const green = isGreenExcused && park ? ` ${greenNearPark(locale, park)}` : '';
  if (weak) {
    return `${t(
      '{0} Punctul slab e {1}.',
      '{0} Its weak point is {1}.',
      lead,
      localize(locale, WEAK_POINT_LABELS[weak.key]),
    )}${green}`;
  }
  if (green) return `${lead}${green}`;
  return t(
    '{0} Niciunul dintre scorurile disponibile nu e slab.',
    '{0} None of the available scores are low.',
    lead,
  );
}

function scoreRing(score: number | null): string {
  const offset = RING_CIRCUMFERENCE * (1 - (score ?? 0) / 100);
  return `<div class="ring2" style="--rs:84px"><svg viewBox="0 0 124 124"><circle class="t" cx="62" cy="62" r="55"/><circle class="v" cx="62" cy="62" r="55" stroke-dasharray="${String(RING_CIRCUMFERENCE)}" style="stroke-dashoffset:${offset.toFixed(2)}"/></svg><div class="n"><b>${score === null ? '–' : String(Math.round(score))}</b><span>/100</span></div></div>`;
}

function hero(report: ReportData, scored: readonly Scored[], map: MapSpec): string {
  const { t, formatNumber, formatDate } = reportFormat(report.locale);
  const { zone } = report;
  const band =
    zone.score === null
      ? t('Fără date', 'No data')
      : localize(report.locale, scoreBand(Math.round(zone.score)).label);
  const positionLine = cityPositionLine(report);
  const average =
    zone.score === null || zone.city_avg === null
      ? ''
      : t('Media orașului {0}.', 'City average: {0}.', String(Math.round(zone.city_avg)));
  const best =
    zone.score === null || zone.city_max === null || zone.city_max === undefined
      ? ''
      : t(' Cel mai bun scor {0}.', ' Best score: {0}.', String(Math.round(zone.city_max)));
  const area = report.sections.investment?.declared.area_m2;
  const declared =
    area === null || area === undefined
      ? `<li>${t('{0}Fără detalii declarate', '{0}No declared details', icon('info'))}</li>`
      : `<li>${t('{0}Suprafață declarată: {1} m²', '{0}Declared floor area: {1} m²', icon('info'), formatNumber(area))}</li>`;
  const mapKey = `<div class="key"><b>${t('Pe hartă', 'On the map')}</b><span><i style="background:#103F32;border-radius:50%;width:10px;height:10px"></i>${t('Adresa', 'Address')}</span><span><i style="background:#8FB05A"></i>${t('Parcuri și grădini', 'Parks and gardens')}</span><span><i style="background:transparent;border:2px solid #3F6E1B;height:10px;width:10px;border-radius:50%"></i>${t('Raza de {0} m', '{0} m radius', String(NEAR_RING_M))}</span></div>`;
  return `<section class="hD"><div class="wrap hd-in"><span class="brand">${logo('scoreDark', 'lg')}<span class="lk score"><span>Property</span><b>Score</b></span></span><span class="hbtn sc">${logo('smart', 'lg')}<span class="lk sc"><span>Smart</span><b>Check</b></span></span></div><div class="wrap hD-g"><div class="hD-txt"><span class="eb-l">${t('Smart Check · raport nr. {0} · generat pe {1}', 'Smart Check · report no. {0} · generated on {1}', String(report.number), esc(formatDate(report.generatedAt)))}</span><h1>${escKeepingRangesTogether(report.addressText)}</h1><p class="lead">${esc(heroLead(report.locale, scored, nearbyPark(report)))}</p><span class="meta-l">${t('{0}Calculat pe datele din {1} · rază de până la 1,2 km', '{0}Based on data from {1} · radius up to 1.2 km', icon('db'), esc(formatDate(report.snapshot.period)))}</span><ul class="facts"><li class="ok2">${t('{0}Raport gata', '{0}Report ready', icon('check'))}</li>${declared}</ul></div><div class="hD-vis"><div class="hD-off"></div><div class="hD-map">${mapHtml(report.locale, map, mapKey)}</div><div class="hD-float">${scoreRing(zone.score)}<div class="zt"><span class="eyebrow">${t('Scor de zonă', 'Area score')}</span><strong>${esc(band)}</strong>${positionLine ? `<span class="pos">${esc(positionLine)}</span>` : ''}<small>${esc(average + best)}</small></div></div><span class="hD-lab">${t('{0}Spații verzi în jurul adresei · OpenStreetMap', '{0}Green spaces around the address · OpenStreetMap', icon('layers'))}</span></div></div></section>`;
}

function cityPositionLine(report: ReportData): string {
  const { t } = reportFormat(report.locale);
  const position = cityPosition(report.zone);
  if (!position) return '';
  const city = report.city.name;
  const { standing } = position;
  if (standing.kind === 'best')
    return t('Printre cele mai bune zone din {0}', 'Among the best areas in {0}', city);
  if (standing.kind === 'worst')
    return t('Printre cele mai slabe zone din {0}', 'Among the weakest areas in {0}', city);
  return position.countsAreas
    ? t(
        'Mai bine decât {0}% din zonele din {1}',
        'Better than {0}% of the areas in {1}',
        String(standing.percent),
        city,
      )
    : t('Mai bine decât {0}% din {1}', 'Better than {0}% of {1}', String(standing.percent), city);
}

function headline(report: ReportData, scored: readonly Scored[]): string {
  const { t } = reportFormat(report.locale);
  if (scored.length === 0)
    return t(
      'Scoruri indisponibile pentru această adresă',
      'Scores are not available for this address',
    );
  const { weak } = weakPoint(scored, nearbyPark(report));
  const position = esc(zonePosition(report));
  if (!weak) return position;
  return `${t('{0}, cu un singur punct slab: ', '{0}, with a single weak point: ', position)}<span class="hl">${esc(localize(report.locale, WEAK_POINT_LABELS[weak.key]))}</span>`;
}

function formattedScoreCount(locale: ReportLocale, count: number): string {
  return reportFormat(locale).plural(count, ['scor', 'score'], 'scoruri', ['de scoruri', 'scores']);
}

function summaryHead(report: ReportData, scored: readonly Scored[]): string {
  const { t, plural } = reportFormat(report.locale);
  const { zone } = report;
  const contexts = [
    report.sections.seismic ? t('riscul seismic', 'seismic risk') : '',
    report.sections.investment ? t('investiția', 'investment') : '',
  ].filter(Boolean);
  const positionLine = cityPositionLine(report);
  const zoneLine =
    zone.score === null
      ? ''
      : [
          t(
            ' Zona primește {0} din 100.',
            ' The area scores {0} out of 100.',
            String(Math.round(zone.score)),
          ),
          positionLine ? `${positionLine}.` : '',
        ]
          .filter(Boolean)
          .join(' ');
  const contextLine = contexts.length
    ? t(
        'Raportul include {0} ca informații de context.',
        'This report includes {0} for context.',
        contexts.join(t(' și ', ' and ')),
      )
    : '';
  const scoreCount = formattedScoreCount(report.locale, scored.length);
  const contextCount = plural(contexts.length, ['context', 'context chapter'], 'contexte', [
    'de contexte',
    'context chapters',
  ]);
  const lead =
    scored.length === 0
      ? contextLine
      : [
          t(
            'Am calculat {0} pe o rază de până la 1,2 km.{1}',
            'We calculated {0} within a radius of up to 1.2 km.{1}',
            scoreCount,
            zoneLine,
          ),
          contextLine,
          t('Fiecare scor are capitolul lui.', 'Each score has its own chapter.'),
        ]
          .filter(Boolean)
          .join(' ');
  return `<div class="sx-head"><div class="eyebrow"><span>${t('Pe scurt', 'At a glance')}</span><span class="acc" style="--c:#3F6478"><i></i>${scoreCount} · ${contextCount}</span></div><h2>${headline(report, scored)}</h2>${lead ? `<p class="lead">${esc(lead)}</p>` : ''}</div>`;
}

function standing(locale: ReportLocale, item: Scored, cityName: string): string {
  const { t } = reportFormat(locale);
  const { percentile } = item.summary;
  if (percentile === null) return '';
  const position = percentileStanding(percentile);
  if (position.kind === 'best')
    return t('Printre cele mai bune zone din oraș.', 'Among the best-scoring areas in the city.');
  if (position.kind === 'worst')
    return t(
      'Printre cele mai slabe zone din oraș.',
      'Among the lowest-scoring areas in the city.',
    );
  return item.summary.histogram_unit === 'built_area_pct'
    ? t(
        'Mai bine decât {0}% din {1}.',
        'Better than {0}% of {1}.',
        String(position.percent),
        cityName,
      )
    : t(
        'Mai bine decât {0}% din zonele din {1}.',
        'Better than {0}% of areas in {1}.',
        String(position.percent),
        cityName,
      );
}

function cardTitle(locale: ReportLocale, item: Scored): string {
  const { t } = reportFormat(locale);
  const name = categoryTheme(locale, item.key).name;
  const percent = Math.round(item.summary.percentile ?? 0);
  if (percent >= TOP_FROM_PERCENT)
    return t('{0}: printre cele mai bune 10% din oraș', '{0}: among the top 10% of the city', name);
  if (percent >= GOOD_FROM_PERCENT)
    return t('{0}: în jumătatea mai bună a orașului', '{0}: in the better half of the city', name);
  if (percent >= BOTTOM_BELOW_PERCENT)
    return t('{0}: în jumătatea mai slabă a orașului', '{0}: in the weaker half of the city', name);
  return t(
    '{0}: printre cele mai slabe 10% din oraș',
    '{0}: among the weakest 10% of the city',
    name,
  );
}

function bigCard(locale: ReportLocale, item: Scored, cityName: string): string {
  const theme = CATEGORY_THEME[item.key];
  return `<div class="bigc" style="--c:${theme.color}"><span class="top">${categoryTile(item.key)}<span class="sc">${String(item.score)}<small>/100</small></span></span><b class="t">${esc(cardTitle(locale, item))}</b><span class="d">${esc(standing(locale, item, cityName))}</span></div>`;
}

function highlights(report: ReportData, scored: readonly Scored[]): string {
  const { t } = reportFormat(report.locale);
  const { good, watch } = highlightGroups(scored);
  const block = (label: string, tone: string, iconHtml: string, items: readonly Scored[]) =>
    items.length === 0
      ? ''
      : `<div class="sC-lab ${tone}">${iconHtml}${label}</div><div class="sC-cards">${items.map((item) => bigCard(report.locale, item, report.city.name)).join('')}</div>`;
  return (
    block(t('Ce e bun', 'What stands out'), 'g', icon('up'), good) +
    block(t('La ce să fii atent', 'What to watch for'), 'b', icon('warn'), watch)
  );
}

function difference(locale: ReportLocale, item: Scored): string {
  const { t } = reportFormat(locale);
  const { percentile } = item.summary;
  if (isFlatDistribution(item.summary))
    return `<span class="dl same">${t('la fel în tot orașul', 'same across the city')}</span>`;
  if (percentile === null) return '<span class="dl"></span>';
  const position = percentileStanding(percentile);
  const isUpper =
    position.kind === 'best' ||
    (position.kind === 'better' && position.percent >= GOOD_FROM_PERCENT);
  const text =
    position.kind === 'best'
      ? t('printre cele mai bune', 'among the best')
      : position.kind === 'worst'
        ? t('printre cele mai slabe', 'among the weakest')
        : t('mai bine decât {0}%', 'better than {0}%', String(position.percent));
  return `<span class="dl ${isUpper ? 'up' : 'dn'}">${text}</span>`;
}

function allScores(report: ReportData, scored: readonly Scored[]): string {
  const { t } = reportFormat(report.locale);
  const totalWeight = scored.reduce((sum, item) => sum + item.summary.weight, 0) || 1;
  const axis = `<div class="scC-ax"><span></span><span class="sc-axis">${[0, 25, 50, 75, 100].map((value) => `<i style="left:${String(value)}%">${String(value)}</i>`).join('')}</span><span></span></div>`;
  const groups = CATEGORY_GROUPS.map((group) => {
    const rows = group.keys.flatMap((key) => {
      const item = scored.find((candidate) => candidate.key === key);
      if (!item) return [];
      const theme = categoryTheme(report.locale, key);
      const weight = Math.round((item.summary.weight / totalWeight) * 100);
      return [
        `<div class="scC-r" style="--c:${theme.color};--bg:${theme.tint}"><span class="nm">${categoryTile(key)}<span><b>${esc(theme.name)}</b><small>${String(weight)}%</small></span></span><span class="pl"><span class="rg" style="left:0;width:${String(item.score)}%"></span><u style="left:${String(item.average)}%"></u><span class="dt" style="left:${String(item.score)}%"><b class="num">${String(item.score)}</b></span></span>${difference(report.locale, item)}</div>`,
      ];
    });
    return rows.length === 0
      ? ''
      : `<div class="glab scC-lab"><span>${esc(localize(report.locale, group.title))}</span></div>${rows.join('')}`;
  });
  const zoneScore = report.zone.score;
  let zone = '';
  if (zoneScore !== null && scored.length > 0) {
    const score = String(Math.round(zoneScore));
    const calculation =
      scored.length === 1
        ? t(
            'Scorul de zonă ({0}) se bazează pe singurul scor disponibil.',
            'The area score ({0}) is based on the only available score.',
            score,
          )
        : t(
            'Scorul de zonă ({0}) este media ponderată a celor {1}.',
            'The area score ({0}) is the weighted average of the {1}.',
            score,
            formattedScoreCount(report.locale, scored.length),
          );
    const context = t(
      'Riscul seismic și investiția sunt context și nu intră în scor.',
      'Seismic risk and investment are context and do not count towards the score.',
    );
    zone = `<p class="hint sc-note">${calculation} ${context}</p>`;
  }
  return `<div class="scsec"><div class="card scC"><div class="sc-h"><div><div class="eyebrow">${t('Toate scorurile · ponderea în scor lângă nume', 'All scores · weights shown next to each name')}</div><h3>${t('Toate scorurile, față de tot orașul', 'All scores compared with the city')}</h3></div><span class="legend"><span><i></i>${t('adresa', 'address')}</span><span><u></u>${t('media orașului', 'city average')}</span></span></div><p class="hint">${t('Fiecare bară pornește de la 0 și se oprește la scorul adresei. Linia neagră e media orașului.', 'Each bar goes from 0 to the address score. The black line shows the city average.')}</p>${axis}${groups.join('')}${zone}</div></div>`;
}

function zoneHistogram(report: ReportData, score: number, histogram: readonly number[]): string {
  const { t } = reportFormat(report.locale);
  const { city_avg: average } = report.zone;
  const { width, height, top } = HISTOGRAM;
  const binWidth = width / histogram.length;
  const binSize = 100 / histogram.length;
  const own = Math.min(histogram.length - 1, Math.floor(score / binSize));
  const grid = [25, 50, 75]
    .map((value) => {
      const x = (value / 100) * width;
      return `<line class="gl" x1="${String(x)}" x2="${String(x)}" y1="${String(top)}" y2="${String(height + top)}"/>`;
    })
    .join('');
  const averageX = ((average ?? 0) / 100) * width;
  const averageOnLeft = averageX < AVERAGE_LABEL_SPACE;
  const layout = histogramPinLayout({
    histogram,
    ownBin: own,
    width,
    baseY: height + top,
    maxBarHeight: height - 8,
    labelBottomY: top,
    pinWidth: PIN.width,
    pinHeight: PIN.height,
    averageLabel:
      average === null
        ? null
        : averageOnLeft
          ? { start: averageX + 6, end: averageX + 6 + AVERAGE_LABEL_SPACE }
          : { start: averageX - 6 - AVERAGE_LABEL_SPACE, end: averageX - 6 },
  });
  const bars = layout.barHeights
    .map((barHeight, index) => {
      const fill = index === own ? '#2F5164' : scoreBand(index * binSize + 2).fill;
      return `<rect class="hb" x="${String(index * binWidth + 2)}" y="${String(height + top - barHeight)}" width="${String(binWidth - 4)}" height="${String(barHeight)}" rx="4" style="fill:${fill}"/>`;
    })
    .join('');
  const averageMark =
    average === null
      ? ''
      : `<line class="av" x1="${String(averageX)}" x2="${String(averageX)}" y1="${String(top - 10)}" y2="${String(height + top)}"/><text class="avt" x="${String(averageX - 6)}" y="${String(top - 14)}" text-anchor="${averageOnLeft ? 'start' : 'end'}" dx="${averageOnLeft ? '12' : '0'}">${t('media orașului · {0}', 'city average · {0}', String(Math.round(average)))}</text>`;
  const connector = layout.connector
    ? `<line class="mepin-l" x1="${String(layout.pinX)}" x2="${String(layout.pinX)}" y1="${String(layout.connector.from)}" y2="${String(layout.connector.to)}"/>`
    : '';
  const pin = `${connector}<g class="mepin" transform="translate(${String(layout.pillX)},${String(layout.pillBottom + 2)})"><rect x="${String(-PIN.width / 2)}" y="-26" width="${String(PIN.width)}" height="${String(PIN.height)}" rx="12"/><text y="-9" text-anchor="middle">${t('adresa · {0}', 'address · {0}', String(score))}</text><path transform="translate(${String(layout.pinX - layout.pillX)},0)" d="M-5 -2 L0 4 L5 -2z"/></g>`;
  const bands = SCORE_BANDS.map((band, index) => {
    const end = SCORE_BANDS[index + 1]?.from ?? 100;
    const x = (band.from / 100) * width;
    const bandWidth = ((end - band.from) / 100) * width;
    return `<rect x="${String(x + 1)}" y="${String(height + top + 8)}" width="${String(bandWidth - 2)}" height="6" rx="3" style="fill:${band.fill}"/><text x="${String(x + bandWidth / 2)}" y="${String(height + top + 30)}" text-anchor="middle">${esc(localize(report.locale, band.label))}</text>`;
  }).join('');
  return `<svg class="fhist d" viewBox="0 0 ${String(width)} ${String(height + top + 44)}">${grid}${bars}${averageMark}${pin}<g class="bandax">${bands}</g></svg>`;
}

function cityShare(locale: ReportLocale, percent: number | null): string {
  const { t } = reportFormat(locale);
  return percent === null ? t('sub 1%', 'under 1%') : String(percent) + '%';
}

function lowerCityShare(locale: ReportLocale, percentile: number): string {
  const { t } = reportFormat(locale);
  const share = lowerShare(percentile);
  if (share.kind === 'under1') return t('sub 1%', 'under 1%');
  if (share.kind === 'over99') return t('peste 99%', 'over 99%');
  return `${String(share.percent)}%`;
}

function formation(report: ReportData, scored: readonly Scored[]): string {
  const { t, formatNumber } = reportFormat(report.locale);
  const { zone } = report;
  if (zone.score === null) return '';
  const score = Math.round(zone.score);
  const place = zoneStanding(zone, score);
  const { histogram, ownBin: own, binSize } = place;
  if (!histogram.length) return '';
  const isBuiltArea = place.unit === 'built_area_pct';
  const builtAreaFacts =
    !isBuiltArea || !place.hasData
      ? ''
      : [
          zone.percentile === null
            ? ''
            : `<li><b>${lowerCityShare(report.locale, zone.percentile)}</b>${t(' din oraș are un scor mai mic', ' of the city scores lower')}</li>`,
          `<li>${t('doar ', 'only ')}<b>${cityShare(report.locale, place.atLeast)}</b>${t(' din oraș are {0}+', ' of the city scores {0}+', String(own * binSize))}</li>`,
        ].join('');
  const cellFacts =
    isBuiltArea || !place.hasData
      ? ''
      : [
          `<li><b>${String(place.belowPercent)}%</b>${t(' din zone au un scor mai mic', ' of areas score lower')}</li>`,
          `<li>${t('doar ', 'only ')}<b>${formatNumber(place.atLeast)}</b>${t(' zone din {0} au {1}+', ' of {0} areas score {1}+', formatNumber(place.total), String(own * binSize))}</li>`,
        ].join('');
  const facts = isBuiltArea ? builtAreaFacts : cellFacts;
  const hint = isBuiltArea
    ? t(
        'Fiecare coloană arată cât din oraș are scoruri apropiate. Zonele cu mai multe clădiri cântăresc mai mult.',
        'Each column shows how much of the city has similar scores. Areas with more buildings count for more.',
      )
    : t(
        'Fiecare coloană e un grup de zone cu scoruri apropiate.',
        'Each column groups areas with similar scores.',
      );
  const { parts, lost } = contributions(scored, score);
  const stack = parts
    .map(
      (part) =>
        `<span style="flex:${part.points.toFixed(2)};--c:${CATEGORY_THEME[part.key].color}">${part.points >= STACK_LABEL_FROM ? formatNumber(part.points, 1) : ''}</span>`,
    )
    .join('');
  const chips = parts
    .map(
      (part) =>
        `<span class="fchip" style="--c:${CATEGORY_THEME[part.key].color}"><i></i>${esc(categoryTheme(report.locale, part.key).name)} <b class="num">${formatNumber(part.points, 1)}</b></span>`,
    )
    .join('');
  return `<div class="fsec"><div class="card fB"><div class="fB-top"><div class="fB-score"><div class="eyebrow">${t('Scorul zonei', 'Area score')}</div><div class="fB-big"><b class="num">${String(score)}</b><span>/100</span></div><div class="fB-band">${esc(localize(report.locale, scoreBand(score).label))}</div><ul>${facts}</ul></div><div class="fB-hist"><h3>${t('Unde se află zona față de tot orașul', 'How the area compares with the rest of the city')}</h3><p class="hint">${hint}</p>${zoneHistogram(report, score, histogram)}</div></div><div class="fB-form"><h3>${t('Din ce se adună cele {0} de puncte', 'Where the {0} points come from', String(score))}</h3><div class="fstack">${stack}<span class="lost" style="flex:${lost.toFixed(2)}">−${formatNumber(lost, 1)}</span></div><div class="fchips">${chips}<span class="fchip lostc"><i></i>${t('pierdut ', 'lost ')}<b class="num">${formatNumber(lost, 1)}</b></span></div></div></div></div>`;
}

export function summaryChapter(report: ReportData): ChapterOutput {
  const scored = scoredCategories(report);
  const center: [number, number] = [report.longitude, report.latitude];
  const green = report.sections.green;
  const heroMap: MapSpec = {
    id: 'map-hero',
    center,
    fit: around(center, NEAR_RING_M * 1.25),
    padding: HERO_MAP_PADDING,
    layers: [
      ...(green
        ? [{ kind: 'fill' as const, data: green.areas, color: '#8FB05A', opacity: 0.75 }]
        : []),
      { kind: 'line', data: ring(center, NEAR_RING_M), color: '#3F6E1B', width: 1.5 },
    ],
    markers: [addressMarker(center, report.addressText.split(',')[0])],
  };
  const scoresPage =
    scored.length === 0
      ? ''
      : `<article class="chapter"><div class="wrap"><div class="sx sC">${allScores(report, scored)}${formation(report, scored)}</div></div></article>`;
  const html = `<article class="chapter cover">${hero(report, scored, heroMap)}<div class="wrap"><div class="sx sC">${summaryHead(report, scored)}${highlights(report, scored)}</div></div></article>${scoresPage}`;
  return { html, maps: [heroMap] };
}
