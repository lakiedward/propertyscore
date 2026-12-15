import type { LngLat } from '@/components/map/map.config';
import type { Tables } from '@/lib/supabase/database.types';
import coressiGreen from './fixtures/smart-check-green-coressi.json';
import freidorfResult from './fixtures/smart-check-report-freidorf.json';
import report140 from '../../../worker/src/report-pdf/fixtures/report-140-scores.json';

type ReportRow = Pick<
  Tables<'online_reports'>,
  | 'id'
  | 'owner_id'
  | 'number'
  | 'status'
  | 'address_text'
  | 'latitude'
  | 'longitude'
  | 'declared_rooms'
  | 'declared_area_m2'
  | 'declared_floor'
  | 'declared_building_floors'
  | 'declared_construction_year'
  | 'overall_score'
  | 'pdf_path'
  | 'created_at'
  | 'generated_at'
  | 'last_error_code'
> & { result: unknown };

export const FREIDORF_REPORT_RESULT: Record<string, unknown> = freidorfResult;

/**
 * Report no. 140 (Bd. Unirii 20, București, area score 73): the real zone and
 * category scores from production, on top of the Freidorf sections.
 */
export function buildReport140Result(
  categories: Record<string, Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    ...freidorfResult,
    city: report140.city,
    zone: report140.zone,
    formula: report140.formula,
    categories: Object.fromEntries(
      Object.entries(report140.categories).map(([key, summary]) => [
        key,
        { ...summary, ...categories[key] },
      ]),
    ),
  };
}

type GreenParkFixture = {
  id: string;
  name: string | null;
  area_ha: number;
  amenities: string[];
  walk_m: number;
  walk_seconds?: number;
  center: [number, number];
};

export const CORESSI_PARKS: GreenParkFixture[] = [
  {
    id: '1472a2cd-c6ae-43bd-9b55-1d9b02e6cf53',
    name: 'Parcul Gheorghe Țițeica',
    area_ha: 0.22,
    amenities: ['playground'],
    walk_m: 5,
    walk_seconds: 3,
    center: [24.165493, 45.791313],
  },
  {
    id: '00598f43-a03a-452f-b5d4-818b61fb1054',
    name: 'Parcul Policlinicii',
    area_ha: 0.23,
    amenities: [],
    walk_m: 685,
    walk_seconds: 483,
    center: [24.160108, 45.79535],
  },
  {
    id: '502bd572-14db-4c1a-8688-571d1f69c463',
    name: 'Parcul Tineretului',
    area_ha: 1.19,
    amenities: ['playground', 'sports'],
    walk_m: 875,
    walk_seconds: 627,
    center: [24.157528, 45.796453],
  },
  {
    id: '5b2f893a-865d-42e2-b2ec-1c3a062688b2',
    name: 'Parcul Vasile Aaron',
    area_ha: 0.95,
    amenities: ['playground'],
    walk_m: 1053,
    walk_seconds: 743,
    center: [24.171915, 45.785746],
  },
  {
    id: '9733ea21-8823-4cf2-92d6-6276328df8c7',
    name: 'Parcul Muzeului de Istorie Naturală',
    area_ha: 0.25,
    amenities: [],
    walk_m: 1156,
    walk_seconds: 822,
    center: [24.154448, 45.79483],
  },
  {
    id: 'f0cfd7f1-af9f-4730-a5db-5f59d8d5045d',
    name: 'Parcul Cetății / Promenada',
    area_ha: 1.81,
    amenities: [],
    walk_m: 1163,
    walk_seconds: 829,
    center: [24.151322, 45.793024],
  },
];

const CORESSI_CATEGORIES: Record<string, { score: number; city_avg: number; percentile: number }> =
  {
    safety: { score: 54, city_avg: 54, percentile: 66 },
    accessibility: { score: 49, city_avg: 35, percentile: 71 },
    fifteen_minute: { score: 79, city_avg: 51, percentile: 75 },
    green: { score: 13, city_avg: 32, percentile: 26 },
    noise: { score: 64, city_avg: 56, percentile: 63 },
    air: { score: 77, city_avg: 78, percentile: 21 },
    industry: { score: 75, city_avg: 88, percentile: 14 },
    education: { score: 92, city_avg: 68, percentile: 67 },
    health: { score: 76, city_avg: 52, percentile: 72 },
  };

type CoressiOptions = {
  scores?: Partial<Record<string, number>>;
  parks?: GreenParkFixture[];
  distanceMethod?: string;
};

export function buildCoressiResult({
  scores = {},
  parks = CORESSI_PARKS,
  distanceMethod = 'pedestrian_routing',
}: CoressiOptions = {}): Record<string, unknown> {
  const base = freidorfResult as unknown as {
    categories: Record<string, Record<string, unknown>>;
    zone: Record<string, unknown>;
    green: Record<string, unknown>;
  };
  const categories = Object.fromEntries(
    Object.entries(base.categories).map(([key, summary]) => {
      const coressi = CORESSI_CATEGORIES[key];
      const score = scores[key] ?? coressi?.score ?? summary.score;
      return [key, { ...summary, ...coressi, score, cell_score: score }];
    }),
  );
  return {
    ...freidorfResult,
    categories,
    zone: { ...base.zone, score: 61, cell_score: 61 },
    green: {
      ...base.green,
      share: { '300': 0.0175, '500': 0.0063, '1000': 0.0174 },
      near_radius_m: 500,
      city_avg_share_near: 0.046,
      distance_method: distanceMethod,
      thresholds: { small_min_ha: 0.5, small_full_m: 300, large_min_ha: 5, large_full_m: 1000 },
      parks,
      areas: coressiGreen.areas,
    },
  };
}

export const BUILT_AREA_HISTOGRAM = [
  0, 0, 0, 0, 0.4, 6.1, 10.2, 9.8, 8.5, 10, 9, 7.6, 12.4, 13.1, 9.3, 3.2, 0.3, 0, 0.1, 0,
];

type ZoneHistogramOptions = {
  unit?: 'built_area_pct' | 'cells';
  score?: number;
  percentile?: number | null;
  histogram?: readonly number[];
  weights?: readonly string[];
};

export function buildZoneHistogramResult({
  unit = 'built_area_pct',
  score,
  percentile,
  histogram,
  weights,
}: ZoneHistogramOptions = {}): Record<string, unknown> {
  const base = freidorfResult as unknown as {
    zone: Record<string, unknown>;
    categories: Record<string, Record<string, unknown>>;
  };
  const { zone } = base;
  const categories = Object.fromEntries(
    Object.entries(base.categories).map(([key, summary]) => [
      key,
      { ...summary, histogram_unit: unit },
    ]),
  );
  return {
    ...freidorfResult,
    categories,
    zone: {
      ...zone,
      ...(unit === 'built_area_pct' ? { histogram: BUILT_AREA_HISTOGRAM, percentile: 41.4 } : {}),
      histogram_unit: unit,
      ...(score === undefined ? {} : { score }),
      ...(percentile === undefined ? {} : { percentile }),
      ...(weights === undefined ? {} : { histogram_weights: weights }),
      ...(histogram === undefined ? {} : { histogram }),
    },
  };
}

export const CORESSI_ADDRESS = {
  address_text: 'Strada Diaconul Coressi, Sibiu',
  latitude: 45.7911945,
  longitude: 24.1648989,
};

let sequence = 0;

const OWNER_ID = 'a0000000-0000-4000-8000-000000000001';

const FREIDORF_ADDRESS = {
  address: 'Freidorf, Timișoara',
  latitude: 45.72912,
  longitude: 21.18007,
};

export function buildCheckOrder() {
  return { ...FREIDORF_ADDRESS, locale: 'ro' as const };
}

export function buildReportRow(overrides: Partial<ReportRow> = {}): ReportRow {
  sequence += 1;
  const id = `d1000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
  return {
    id,
    owner_id: OWNER_ID,
    number: sequence,
    status: 'ready',
    address_text: FREIDORF_ADDRESS.address,
    latitude: FREIDORF_ADDRESS.latitude,
    longitude: FREIDORF_ADDRESS.longitude,
    declared_rooms: null,
    declared_area_m2: null,
    declared_floor: null,
    declared_building_floors: null,
    declared_construction_year: null,
    overall_score: 46,
    pdf_path: `${OWNER_ID}/${id}.pdf`,
    created_at: '2026-11-19T13:58:40.000Z',
    generated_at: '2026-11-19T13:59:23.517Z',
    last_error_code: null,
    result: FREIDORF_REPORT_RESULT,
    ...overrides,
  };
}

export function toMyReportRow({
  id,
  number,
  status,
  address_text,
  overall_score,
  pdf_path,
  created_at,
  generated_at,
  last_error_code,
}: ReportRow) {
  return {
    id,
    number,
    status,
    address_text,
    overall_score,
    pdf_path,
    created_at,
    generated_at,
    last_error_code,
  };
}

const SHARED_HIDDEN_COLUMNS = new Set(['pdf_path', 'last_error_code', 'owner_id']);

export function toSharedReportRow(row: ReportRow) {
  return Object.fromEntries(
    Object.entries(row).filter(([column]) => !SHARED_HIDDEN_COLUMNS.has(column)),
  );
}

export const SAVED_WALK_POLYLINE = '_alsT_ouceAAn@';
export const ONE_POINT_WALK_POLYLINE = '_alsT_ouceA';
export const TRANSIT_MAP_POINTS: readonly [LngLat, LngLat] = [
  [20, 45],
  [20.02, 45.02],
];

type SavedMapGeometry = {
  walkingPolylines?: readonly string[];
  transitLines?: readonly (readonly LngLat[])[];
};

export function buildSavedWalkReport(
  distanceMethod = 'pedestrian_routing',
  { walkingPolylines = [SAVED_WALK_POLYLINE], transitLines }: SavedMapGeometry = {},
) {
  const distribution = { score: 63, percentile: 65, city_avg: 46, histogram: [] };
  const shops = Array.from({ length: Math.max(1, walkingPolylines.length) }, (_, index) => ({
    id: `shop-${index + 1}`,
    category: 'supermarket',
    lng: 20.02 + index * 0.01,
    lat: 45.02 + index * 0.01,
    minutes: 7 + index,
    name: null,
  }));
  const walking = {
    status: 'scored',
    covered: 2,
    total: 3,
    distance_method: distanceMethod,
    walk_speed_kmh: 4.5,
    groups: [],
    categories: [
      { key: 'pharmacy', group: 'pharmacies', t1_min: 14, n15: 1, status: 'ok' },
      { key: 'supermarket', group: 'shops', t1_min: 7, n15: shops.length, status: 'ok' },
      { key: 'restaurant', group: 'food_drink', t1_min: 19, n15: 0, status: 'missing' },
    ],
    places: [
      { id: 'pharmacy-1', category: 'pharmacy', lng: 20.01, lat: 45.01, minutes: 14, name: null },
      ...shops,
    ],
    isochrones: [],
    routes:
      distanceMethod === 'pedestrian_routing'
        ? walkingPolylines.map((polyline6, index) => ({
            place_id: `shop-${index + 1}`,
            minutes: 7 + index,
            distance_m: 500 + index * 100,
            polyline6,
          }))
        : [],
  };
  const accessibility = transitLines && {
    status: 'scored',
    data_quality: 'gtfs',
    reference_date: null,
    stops: [],
    routes: [],
    destinations: [
      {
        id: 'station-1',
        kind: 'train_station',
        label: { ro: 'Gară', en: 'Train station' },
        location: TRANSIT_MAP_POINTS[1],
        minutes: 15,
        by_walking: false,
        walk: 5,
        wait: 1,
        ride: 9,
        transfers: 0,
        route: null,
        path: transitLines.map((coordinates) => ({ mode: 'transit', coordinates })),
      },
    ],
  };
  return buildReportRow({
    address_text: 'Test Address 10',
    latitude: 45,
    longitude: 20,
    pdf_path: null,
    overall_score: 52,
    result: {
      city: { slug: 'test-city', name: 'Test City' },
      snapshot: { period: '2026-10-01', source_dates: {} },
      zone: distribution,
      categories: { fifteen_minute: { ...distribution, weight: 1 } },
      fifteen_minute: walking,
      accessibility,
    },
  });
}
