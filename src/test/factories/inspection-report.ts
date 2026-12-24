import type { InspectionReport } from '@/features/inspection-report';

export const REPORT_ID = 'd3000000-0000-4000-8000-000000000001';

export function buildInspectionReport(overrides: Partial<InspectionReport> = {}): InspectionReport {
  return {
    id: REPORT_ID,
    number: 1042,
    visited_at: '2026-12-10T09:00:00.000Z',
    inspector_name: 'Mihai Test',
    score: 7.5,
    property: {
      address_text: 'Str. Paris 3, ap. 9',
      city_name: 'Timișoara',
      property_type: 'apartment',
      area_m2: 62,
      floor: 2,
      building_floors: 4,
      year_built: 1986,
    },
    categories: [
      {
        id: 'c1',
        name_ro: 'Structură',
        name_en: 'Structure',
        icon: 'building-2',
        score: 5,
        questions: [
          {
            id: 'q1',
            text_ro: 'Pereții au fisuri?',
            text_en: 'Do the walls have cracks?',
            answer: 'problem',
            note: 'Fisură de 2 mm lângă fereastră.',
            photos: [
              {
                id: 'p1',
                path: `${REPORT_ID}/question/a.webp`,
                thumbnail_path: `${REPORT_ID}/question/a-thumb.webp`,
              },
            ],
          },
          {
            id: 'q2',
            text_ro: 'Tavanul e drept?',
            text_en: 'Is the ceiling level?',
            answer: 'good',
            note: null,
            photos: [],
          },
        ],
      },
      {
        id: 'c2',
        name_ro: 'Gaze',
        name_en: 'Gas',
        icon: 'flame',
        score: null,
        questions: [
          {
            id: 'q3',
            text_ro: 'Instalația de gaz e în regulă?',
            text_en: 'Is the gas installation in order?',
            answer: 'not_applicable',
            note: null,
            photos: [],
          },
        ],
      },
    ],
    consent: {
      signed_at: '2026-12-10T09:05:00.000Z',
      signer_role: 'owner',
      language: 'ro',
      signer_name: 'Ana Test',
      sections: [
        {
          title: 'Fotografii în locuință',
          text: 'Inspectorul face fotografii.',
          check: 'Sunt de acord cu fotografiile.',
          accepted: true,
        },
      ],
    },
    ...overrides,
  };
}
