import {
  BusIcon,
  ClockIcon,
  FlagIcon,
  FlameIcon,
  GaugeIcon,
  HouseIcon,
  LeafIcon,
  LightbulbIcon,
  MapPinIcon,
  MoonIcon,
  PillIcon,
  HeartPulseIcon,
  RouteIcon,
  ShieldIcon,
  ShoppingBagIcon,
  TrainFrontIcon,
  WineIcon,
  type LucideIcon,
} from 'lucide-react';
import type { LngLat } from '@/components/map/map.config';
import { formatNumber } from '@/i18n/format';
import type { ReportResult } from './report.types';

type Safety = NonNullable<ReportResult['sections']['safety']>;
export type SafetyLandmark = Safety['landmarks'][number];
export type SafetyElements = NonNullable<Safety['elements']>;
export type SafetyWhen = 'day' | 'night';

type SafetyTypeMeta = { icon: LucideIcon; colorVar: string };

const FALLBACK_TYPE: SafetyTypeMeta = { icon: MapPinIcon, colorVar: '--ps-green-500' };

const SAFETY_TYPES: Readonly<Record<string, SafetyTypeMeta>> = {
  lighting: { icon: LightbulbIcon, colorVar: '--ps-amber-400' },
  shop: { icon: ShoppingBagIcon, colorVar: '--ps-slate-700' },
  nonstop: { icon: ClockIcon, colorVar: '--ps-violet-600' },
  mixed_use: { icon: HouseIcon, colorVar: '--ps-slate-700' },
  police: { icon: ShieldIcon, colorVar: '--ps-sky-600' },
  fire_station: { icon: FlameIcon, colorVar: '--ps-coral-600' },
  diplomatic: { icon: FlagIcon, colorVar: '--ps-aqua-600' },
  bar: { icon: WineIcon, colorVar: '--ps-berry-600' },
  park: { icon: LeafIcon, colorVar: '--ps-leaf-600' },
  park_lit: { icon: LeafIcon, colorVar: '--ps-leaf-600' },
  isolated_passage: { icon: RouteIcon, colorVar: '--ps-ochre-600' },
  train_station: { icon: TrainFrontIcon, colorVar: '--ps-steel-600' },
  train_halt: { icon: TrainFrontIcon, colorVar: '--ps-steel-600' },
  transit_stop: { icon: BusIcon, colorVar: '--ps-steel-600' },
};

const FORMULA_STEPS: Readonly<Record<string, SafetyTypeMeta>> = {
  night_offset: { icon: MoonIcon, colorVar: '--ps-violet-600' },
  far_types: { icon: MapPinIcon, colorVar: '--ps-slate-700' },
  limit: { icon: GaugeIcon, colorVar: '--ps-slate-700' },
};

export function safetyTypeMeta(type: string): SafetyTypeMeta {
  return SAFETY_TYPES[type] ?? FORMULA_STEPS[type] ?? FALLBACK_TYPE;
}

export type SafetyRow = {
  type: string;
  points: number;
  count: number;
  nearestM: number | null;
  isStep: boolean;
};

export type SafetyBreakdown = {
  start: number;
  score: number;
  adjustment: number | null;
  scale: number | null;
  raises: SafetyRow[];
  lowers: SafetyRow[];
  up: number;
  down: number;
  kept: number;
  lost: number;
  farTypes: { type: string; distanceM: number | null }[];
  hasFarStep: boolean;
};

export function safetyMomentScore(safety: Safety, when: SafetyWhen): number {
  if (safety.schema_version === 2) {
    return Math.round(when === 'day' ? safety.address_day : safety.address_night);
  }
  return Math.round(safety.address[when].score);
}

type SafetyMoment = Safety['address'][SafetyWhen];

function contributionRows(moment: SafetyMoment): SafetyRow[] {
  return moment.contributions.map((item) => ({
    type: item.type,
    points: Math.round(item.points),
    count: item.count,
    nearestM: item.nearest_m,
    isStep: false,
  }));
}

function waterfallRows(
  moment: SafetyMoment,
  waterfall: NonNullable<SafetyMoment['waterfall']>,
): SafetyRow[] {
  const byType = new Map(moment.contributions.map((item) => [item.type, item]));
  return waterfall
    .filter((step) => step.key !== 'start')
    .map((step) => {
      const item = byType.get(step.key);
      return {
        type: step.key,
        points: Math.round(step.points),
        count: item?.count ?? 0,
        nearestM: item?.nearest_m ?? null,
        isStep: step.key in FORMULA_STEPS,
      };
    });
}

export function safetyBreakdown(safety: Safety, when: SafetyWhen): SafetyBreakdown {
  const moment = safety.address[when];
  const start = Math.round(safety.address.start);
  const score = safetyMomentScore(safety, when);
  const isV2 = safety.schema_version === 2;
  const waterfall = isV2 ? moment.waterfall : undefined;
  const rows = (waterfall ? waterfallRows(moment, waterfall) : contributionRows(moment)).filter(
    (row) => row.points !== 0,
  );
  const raises = rows.filter((row) => row.points > 0).sort((a, b) => b.points - a.points);
  const lowers = rows.filter((row) => row.points < 0).sort((a, b) => a.points - b.points);
  const down = lowers.reduce((sum, row) => sum - row.points, 0);
  const up = waterfall
    ? raises.reduce((sum, row) => sum + row.points, 0)
    : Math.max(0, Math.round(moment.score) - start + down);
  const isScaled = isV2 && safety.scale_adjustment !== undefined;
  const stretch = isScaled ? Math.round(safety.scale_adjustment?.[when] ?? 0) : 0;
  const scale = stretch === 0 ? null : stretch;
  const adjustment = isV2 ? score - stretch - (start + up - down) : null;
  const barEnd = isScaled || !isV2 ? score : start + up - down;
  const kept = Math.max(0, barEnd - start);
  const farTypes = moment.far_types.map((type) => ({
    type,
    distanceM: nearestLandmark(safety.landmarks, type)?.distance_m ?? null,
  }));
  return {
    start,
    score,
    adjustment,
    scale,
    raises,
    lowers,
    up,
    down,
    kept,
    lost: Math.min(down, Math.max(0, 100 - start - kept)),
    farTypes,
    hasFarStep: rows.some((row) => row.type === 'far_types'),
  };
}

function nearestLandmark(
  landmarks: readonly SafetyLandmark[],
  type: string,
): SafetyLandmark | undefined {
  return landmarks
    .filter((landmark) => landmark.type === type)
    .sort((left, right) => left.distance_m - right.distance_m)[0];
}

const CHIP_TYPES = [
  'lighting',
  'shop',
  'nonstop',
  'diplomatic',
  'transit_stop',
  'bar',
  'park',
  'isolated_passage',
  'police',
  'fire_station',
  'train_station',
] as const;

export function landmarkTypes(landmarks: readonly SafetyLandmark[]): string[] {
  const present = new Set(landmarks.map((landmark) => landmark.type));
  const extra = [...present].filter((type) => !(CHIP_TYPES as readonly string[]).includes(type));
  return [...CHIP_TYPES, ...extra];
}

const HELP_LANDMARKS = ['nonstop', 'police', 'fire_station'] as const;
const HELP_LAYERS: Readonly<Record<string, { icon: LucideIcon; colorVar: string }>> = {
  h5: { icon: PillIcon, colorVar: '--ps-aqua-600' },
  h4: { icon: HeartPulseIcon, colorVar: '--ps-berry-600' },
};
const WALK_METRES_PER_MINUTE = 80;
const WALKABLE_M = 1500;
const CAR_METRES_PER_MINUTE = 500;

export type HelpRow = {
  key: string;
  icon: LucideIcon;
  colorVar: string;
  titleKey: string;
  name: string | null;
  metres: number | null;
  minutes: number | null;
  mode: 'walk' | 'car';
  barValue: number;
};

export function helpRows(result: ReportResult): HelpRow[] {
  const { safety, health } = result.sections;
  if (!safety) return [];
  const landmarks = HELP_LANDMARKS.flatMap((type): HelpRow[] => {
    const nearest = nearestLandmark(safety.landmarks, type);
    if (!nearest) return [];
    const meta = safetyTypeMeta(type);
    return [
      {
        key: type,
        icon: meta.icon,
        colorVar: meta.colorVar,
        titleKey: type,
        name: nearest.name,
        metres: nearest.distance_m,
        minutes: null,
        mode: nearest.distance_m <= WALKABLE_M ? 'walk' : 'car',
        barValue: nearest.distance_m,
      },
    ];
  });
  const medical = (health?.layers ?? []).flatMap((layer): HelpRow[] => {
    const meta = HELP_LAYERS[layer.key];
    if (!meta || layer.minutes === null) return [];
    return [
      {
        key: layer.key,
        icon: meta.icon,
        colorVar: meta.colorVar,
        titleKey: layer.key,
        name: layer.place?.name ?? null,
        metres: null,
        minutes: layer.minutes,
        mode: layer.mode === 'car' ? 'car' : 'walk',
        barValue:
          layer.minutes * (layer.mode === 'car' ? CAR_METRES_PER_MINUTE : WALK_METRES_PER_MINUTE),
      },
    ];
  });
  return [...landmarks, ...medical].sort((a, b) => a.barValue - b.barValue);
}

export function mapRadiusM(landmarks: readonly SafetyLandmark[]): number {
  const MIN_M = 1100;
  const MAX_M = 1400;
  const PADDING_M = 120;
  const reach = Math.max(
    MIN_M,
    ...landmarks
      .filter((l) => l.distance_m + PADDING_M <= MAX_M)
      .map((l) => l.distance_m + PADDING_M),
  );
  return Math.min(reach, MAX_M);
}

export function formatDistanceM(metres: number): string {
  if (metres < 1000) {
    return formatNumber(Math.round(metres / 10) * 10 || Math.round(metres), {
      style: 'unit',
      unit: 'meter',
    });
  }
  return formatNumber(metres / 1000, {
    style: 'unit',
    unit: 'kilometer',
    maximumFractionDigits: 1,
  });
}

const WALK_DETOUR = 1.3;

export function walkMinutes(metres: number): number {
  return Math.max(1, Math.round((metres * WALK_DETOUR) / WALK_METRES_PER_MINUTE));
}

const CHIP_OF_TYPE: Readonly<Record<string, string>> = {
  park_lit: 'park',
  train_halt: 'train_station',
};

export function chipOfType(type: string): string {
  return CHIP_OF_TYPE[type] ?? type;
}

export const ICON_ELEMENT_TYPES: ReadonlySet<string> = new Set([
  'nonstop',
  'diplomatic',
  'police',
  'fire_station',
  'train_station',
  'train_halt',
]);

export const HIDDEN_CHIPS_BY_DEFAULT: ReadonlySet<string> = new Set(['transit_stop']);

const EARTH_RADIUS_M = 6_371_008.8;

function straightDistanceM(from: LngLat, to: LngLat): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(to[1] - from[1]);
  const longitudeDelta = toRadians(to[0] - from[0]);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from[1])) * Math.cos(toRadians(to[1])) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(haversine));
}

function elementPositions(elements: SafetyElements, chip: string): LngLat[] {
  const ofChip = <T>(groups: Readonly<Record<string, readonly T[]>>) =>
    Object.entries(groups).flatMap(([type, items]) => (chipOfType(type) === chip ? items : []));
  return [
    ...ofChip(elements.points),
    ...ofChip(elements.lines).flat(),
    ...ofChip(elements.areas).flat(2),
  ];
}

export type NearestElement = { position: LngLat; distanceM: number };

export function nearestElement(
  safety: Pick<Safety, 'landmarks' | 'elements'>,
  chip: string,
  center: LngLat,
): NearestElement | null {
  const landmark = safety.landmarks
    .filter((item) => chipOfType(item.type) === chip)
    .sort((left, right) => left.distance_m - right.distance_m)[0];
  if (landmark) return { position: landmark.location, distanceM: landmark.distance_m };
  if (!safety.elements) return null;
  let nearest: NearestElement | null = null;
  for (const position of elementPositions(safety.elements, chip)) {
    const distanceM = straightDistanceM(center, position);
    if (!nearest || distanceM < nearest.distanceM) nearest = { position, distanceM };
  }
  return nearest;
}

export function midpoint(from: LngLat, to: LngLat): LngLat {
  return [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
}
