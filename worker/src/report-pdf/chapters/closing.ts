import type { ChapterBuilder } from '../chapter.ts';
import { sourceDate } from '../components.ts';
import { esc, reportFormat, type Copy, labelFor, localize } from '../format.ts';
import { icon, logo, type IconName } from '../icons.ts';
import { SOURCE_LABELS } from '../labels.ts';

const SITE_ORIGIN = 'https://propertyscore-app.netlify.app';
/** Formula v5 is the first one scored on the national scale (December 2026). */
const NATIONAL_SCALE_FROM = 5;
const FORMULA_LABEL = /^v(\d+)$/;

function usesNationalScale(label: string | null): boolean {
  const match = label === null ? null : FORMULA_LABEL.exec(label);
  return match !== null && Number(match[1]) >= NATIONAL_SCALE_FROM;
}

const SOURCE_GROUPS: readonly { title: Copy; icon: IconName; keys: readonly string[] }[] = [
  {
    title: ['Hartă și străzi', 'Maps and streets'],
    icon: 'map',
    keys: ['osm', 'walk_routing', 'noise'],
  },
  { title: ['Transport', 'Transport'], icon: 'bus', keys: ['gtfs'] },
  {
    title: ['Aer și industrie', 'Air and industry'],
    icon: 'wind',
    keys: ['cams', 'eea_stations', 'eea_air_map', 'eea_industrial'],
  },
  { title: ['Servicii', 'Services'], icon: 'heart', keys: ['siiir', 'cnas', 'ms_upu'] },
  { title: ['Seismic', 'Seismic risk'], icon: 'act', keys: ['seismic'] },
];

export const closingChapter: ChapterBuilder = (report) => {
  const { t, formatMonth } = reportFormat(report.locale);
  const dates = report.snapshot.sourceDates;
  const grouped = new Set(SOURCE_GROUPS.flatMap((group) => group.keys));
  const others = Object.keys(dates).filter(
    (key) => !grouped.has(key) && SOURCE_LABELS[key] !== undefined && !key.endsWith('_year'),
  );
  const groups = [
    ...SOURCE_GROUPS,
    { title: ['Altele', 'Other'] as const, icon: 'info' as const, keys: others },
  ]
    .map((group) => {
      const rows = group.keys.flatMap((key) => {
        const date = sourceDate(report, key);
        return date === null
          ? []
          : [
              `<div class="sr"><span>${esc(labelFor(report.locale, SOURCE_LABELS, key))}</span><span class="dt">${esc(date)}</span></div>`,
            ];
      });
      return rows.length === 0
        ? ''
        : `<div class="bB-s"><div class="sgh">${icon(group.icon)}${esc(localize(report.locale, group.title))}</div>${rows.join('')}</div>`;
    })
    .join('');
  const inspectionUrl = new URL('/inspection', SITE_ORIGIN);
  if (report.id) inspectionUrl.searchParams.set('report', report.id);
  const checkUrl = new URL('/check', SITE_ORIGIN);
  const book = `<a class="bB-book" href="${esc(inspectionUrl.href)}">${t('Programează inspecția · 500 lei', 'Book the inspection · RON 500')}</a>`;
  const another = `<a class="bB-another" href="${esc(checkUrl.href)}">${t('Verifică altă adresă', 'Check another address')}</a>`;
  const next = `<section class="bB-next"><div class="eyebrow">${t('Pasul următor', 'Next step')}</div><h2>${t('Raportul descrie zona. Verifică și apartamentul.', 'This report describes the area. Check the property too.')}</h2><div class="bB-pc one"><div class="pcard fiz"><div class="top"><span class="lock fiz"><span class="tile">${logo('fizic')}</span>Property <span class="tag">Fizic</span></span></div><div class="inc"><span class="lock sc"><span class="tile">${logo('smart')}</span>Smart <span class="tag">Check</span></span>${t(' raportul online e inclus', ' online report included')}</div><p><b>${t('Starea apartamentului o verifică un inspector,', 'An inspector checks the condition of the property on site,')}</b>${t(' la fața locului: întrebări, fotografii, plan și tur 360°.', ' with questions, photographs, a floor plan and a 360° tour.')}</p>${book}</div></div>${another}</section>`;
  const recalibrated = usesNationalScale(report.formulaLabel)
    ? t(' Scara recalibrată în decembrie 2026.', ' Scale recalibrated in December 2026.')
    : '';
  const method = `<section class="bB-meth"><div class="eyebrow">${t('Surse și date', 'Sources and data')}</div><h3>${t('Raportul tău păstrează scorul calculat azi. O verificare nouă folosește datele și formula zilei.', 'Your report keeps the score calculated today. A new check uses the data and formula of that day.')}</h3><p class="l">${t('Unde nu avem date bune, îți spunem.', 'We tell you where reliable data is missing.')}</p><div class="bB-st">${groups}</div><p class="snap">${t('{0}Date din {1} · {2}.', '{0}Data from {1} · {2}.', icon('info'), esc(formatMonth(report.snapshot.period)), esc(report.city.name))}${recalibrated}</p></section>`;
  return {
    html: `<article class="chapter closing"><div class="wrap"><div class="below bx"><div class="bB">${next}${method}</div></div></div></article>`,
    maps: [],
  };
};
