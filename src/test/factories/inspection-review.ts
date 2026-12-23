import type { InspectionReview, ReviewListItem } from '@/features/inspection-review';

export function buildReviewListItem(overrides: Partial<ReviewListItem> = {}): ReviewListItem {
  return {
    id: 'd1000000-0000-4000-8000-000000000001',
    number: 1001,
    status: 'completed',
    review_status: 'submitted',
    address_text: 'Str. Mureș 14',
    city_name: 'Timișoara',
    inspector_name: 'Mihai Dobre',
    is_inspector_active: true,
    starts_at: '2026-12-20T08:00:00.000Z',
    score: 8.5,
    problem_count: 1,
    not_applicable_count: 2,
    waiting_since: '2026-12-20T10:00:00.000Z',
    submitted_at: '2026-12-20T10:00:00.000Z',
    resubmitted_at: null,
    changes_requested_at: null,
    approved_at: null,
    total_count: 1,
    ...overrides,
  };
}

export function buildReviewDetail(
  overrides: Partial<InspectionReview['review']> = {},
): InspectionReview['review'] {
  return {
    id: 'd1000000-0000-4000-8000-000000000001',
    number: 1001,
    review_status: 'submitted',
    review_version: 1,
    form_version_id: 'wv1',
    starts_at: '2026-12-20T08:00:00.000Z',
    submitted_at: '2026-12-20T10:00:00.000Z',
    resubmitted_at: null,
    changes_requested_at: null,
    approved_at: null,
    client_name: 'Ion Țurcanu',
    inspector_name: 'Mihai Dobre',
    inspector_phone: '+40744210330',
    is_inspector_active: true,
    approved_by_name: null,
    completion_confirmed_by: 'Ion Țurcanu',
    property: {
      address_text: 'Str. Mureș 14',
      city_name: 'Timișoara',
      area_m2: 55,
      floor: 2,
      building_floors: 4,
      year_built: 1980,
    },
    score: 8.5,
    categories: [
      { category_id: 'wc1', answered: 1, total: 1, score: 5 },
      { category_id: 'wc2', answered: 1, total: 1, score: null },
    ],
    problem_count: 1,
    not_applicable_count: 1,
    missing: [],
    changed_question_ids: [],
    notes: [],
    ...overrides,
  };
}
