import type { ReadyReport } from './report.types';
export const CLOSING_BUILDING_ID = 'report-closing-building';

const VIEWING_QUESTION_TOPIC = {
  bedroom_facade_side: 'noise',
  construction_year: 'building',
  stairs_without_elevator: 'building',
  ground_floor_damp_and_security: 'building',
  top_floor_roof_and_insulation: 'building',
  consolidation_and_expertise: 'seismic',
  seismic_risk_class: 'seismic',
} as const;

type ViewingQuestionCode = keyof typeof VIEWING_QUESTION_TOPIC;

export type ViewingQuestionTopic = (typeof VIEWING_QUESTION_TOPIC)[ViewingQuestionCode];

export type ViewingQuestion = { code: ViewingQuestionCode; topic: ViewingQuestionTopic };

function isViewingQuestionCode(code: string): code is ViewingQuestionCode {
  return Object.hasOwn(VIEWING_QUESTION_TOPIC, code);
}

export function viewingQuestions(report: ReadyReport): ViewingQuestion[] {
  const { questions, seismic } = report.result.sections;
  const codes = new Set([...(questions?.codes ?? []), ...(seismic?.question_codes ?? [])]);
  return [...codes]
    .filter(isViewingQuestionCode)
    .map((code) => ({ code, topic: VIEWING_QUESTION_TOPIC[code] }));
}

const BUILDING_PERIODS = ['before_1963', 'p13', 'p100_1978', 'p100_1992', 'p100_2006'] as const;

type BuildingPeriod = (typeof BUILDING_PERIODS)[number];

export type ReportBuilding = {
  year: number;
  period: BuildingPeriod | null;
};

function isBuildingPeriod(period: string): period is BuildingPeriod {
  return BUILDING_PERIODS.some((known) => known === period);
}

export function reportBuilding(report: ReadyReport): ReportBuilding | null {
  const building = report.result.sections.seismic?.building ?? null;
  if (building) {
    return {
      year: building.construction_year,
      period: isBuildingPeriod(building.period) ? building.period : null,
    };
  }
  const year = report.declared_construction_year;
  return year === null ? null : { year, period: null };
}

export type DeclaredFloor =
  { kind: 'ground' } | { kind: 'basement' } | { kind: 'floor'; floor: number };

export function declaredFloor(floor: number | null): DeclaredFloor | null {
  if (floor === null) return null;
  if (floor === 0) return { kind: 'ground' };
  if (floor < 0) return { kind: 'basement' };
  return { kind: 'floor', floor };
}

export function hasDeclaredDetails(report: ReadyReport): boolean {
  return [
    report.declared_rooms,
    report.declared_area_m2,
    report.declared_floor,
    report.declared_building_floors,
    report.declared_has_elevator,
    report.declared_construction_year,
  ].some((value) => value !== null);
}
