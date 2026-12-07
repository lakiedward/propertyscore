import { VIEWING_DESTINATIONS } from '../chapter.ts';
import { esc, reportFormat } from '../format.ts';
import type { ReportData } from '../report-data.ts';
import { interpolate, reportSiteCopy } from '../site-copy.ts';

type ClosingCopy = ReturnType<typeof reportSiteCopy>['chapters']['closing'];

const QUESTION_TOPICS = {
  bedroom_facade_side: 'noise',
  construction_year: 'building',
  stairs_without_elevator: 'building',
  ground_floor_damp_and_security: 'building',
  top_floor_roof_and_insulation: 'building',
  consolidation_and_expertise: 'seismic',
  seismic_risk_class: 'seismic',
} as const satisfies Record<
  keyof ClosingCopy['questions']['items'],
  keyof ClosingCopy['questions']['topics']
>;

function isQuestionCode(code: string): code is keyof typeof QUESTION_TOPICS {
  return Object.hasOwn(QUESTION_TOPICS, code);
}

function card(copy: { eyebrow: string; title: string }, content: string, id?: string): string {
  const anchor = id === undefined ? '' : ` id="${esc(id)}"`;
  return `<section class="viewing-card"${anchor}>
    <div class="eyebrow">${esc(copy.eyebrow)}</div>
    <h3>${esc(copy.title)}</h3>
    ${content}
  </section>`;
}

function questionsCard(report: ReportData, copy: ClosingCopy['questions']): string {
  const codes = new Set([
    ...report.questionCodes,
    ...(report.sections.seismic?.question_codes ?? []),
  ]);
  const rows = [...codes].filter(isQuestionCode).map((code) => {
    const topic = QUESTION_TOPICS[code];
    const topicName = copy.topics[topic];
    const label =
      topic === 'building' ? copy.openBuilding : interpolate(copy.openTopic, { topic: topicName });
    return `<li><span>${esc(copy.items[code])}</span><a href="#${VIEWING_DESTINATIONS[topic]}" aria-label="${esc(label)}">${esc(topicName)}</a></li>`;
  });
  return card(
    copy,
    rows.length > 0
      ? `<p>${esc(copy.lead)}</p><ul class="viewing-questions">${rows.join('')}</ul>`
      : `<p>${esc(copy.empty)}</p>`,
  );
}

function buildingCard(report: ReportData, copy: ClosingCopy['building']): string {
  const building = report.sections.seismic?.building;
  const year = building?.construction_year ?? report.declared.constructionYear;
  const period = building?.period;
  const periodCopy =
    period && Object.hasOwn(copy.periods, period)
      ? copy.periods[period as keyof typeof copy.periods]
      : null;
  const yearText =
    year === null ? copy.unknownYear : interpolate(copy.year, { year: String(year) });
  const checks = periodCopy
    ? `<p>${esc(interpolate(copy.period, { period: periodCopy.name }))}</p>
       <div class="viewing-check"><b>${esc(copy.check)}</b><p>${esc(periodCopy.check)}</p></div>`
    : '';
  return card(
    copy,
    `<p>${esc(yearText)}</p>${checks}<p class="viewing-note">${esc(copy.notTheBuilding)}</p>`,
    VIEWING_DESTINATIONS.building,
  );
}

function declaredCard(report: ReportData, copy: ClosingCopy['declared']): string {
  const { rooms, areaM2, floor, buildingFloors, hasElevator, constructionYear } = report.declared;
  const { formatDecimal } = reportFormat(report.locale);
  const { values, labels } = copy;
  const floorValue =
    floor === null
      ? null
      : floor === 0
        ? values.groundFloor
        : floor < 0
          ? values.basement
          : formatDecimal(floor);
  const rows = [
    [labels.rooms, rooms === null ? null : formatDecimal(rooms)],
    [
      labels.area,
      areaM2 === null ? null : interpolate(values.area, { area: formatDecimal(areaM2) }),
    ],
    [labels.floor, floorValue],
    [labels.buildingFloors, buildingFloors === null ? null : formatDecimal(buildingFloors)],
    [labels.elevator, hasElevator === null ? null : hasElevator ? values.yes : values.no],
    [labels.year, constructionYear === null ? null : String(constructionYear)],
  ] as const;
  if (rows.every(([, value]) => value === null)) {
    return card(copy, `<p>${esc(copy.none)}</p>`);
  }
  const details = rows
    .map(
      ([label, value]) =>
        `<div><dt>${esc(label)}</dt><dd>${esc(value ?? copy.notDeclared)}</dd></div>`,
    )
    .join('');
  return card(copy, `<dl class="viewing-declared">${details}</dl>`);
}

export function closingDetails(report: ReportData): string {
  const { questions, building, declared } = reportSiteCopy(report.locale).chapters.closing;
  return `${questionsCard(report, questions)}
    <div class="viewing-details">
      ${buildingCard(report, building)}
      ${declaredCard(report, declared)}
    </div>`;
}
