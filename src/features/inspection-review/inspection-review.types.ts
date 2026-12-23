import type { Database } from '@/lib/supabase/database.types';
import type { NullableColumns } from '@/lib/supabase/nullable-columns';
import type { getInspectionReview } from './api/inspection-review.api';

export const REVIEW_TABS = ['submitted', 'changes_requested', 'approved'] as const;

export type ReviewTab = (typeof REVIEW_TABS)[number];

type ReviewRow = Database['public']['Functions']['admin_inspection_reviews']['Returns'][number];

export type ReviewListItem = NullableColumns<
  ReviewRow,
  'inspector_name' | 'score' | 'resubmitted_at' | 'changes_requested_at' | 'approved_at'
>;

export type ReviewCounts = Record<ReviewTab, number>;

export type InspectionReview = Awaited<ReturnType<typeof getInspectionReview>>;

export type ReviewQuestion = InspectionReview['questions'][number];

export type ReviewCategory = InspectionReview['categories'][number];

export type ReviewAnswer = InspectionReview['answers'][number];

export type ReviewMedia = InspectionReview['media'][number];

export type ReviewNote = InspectionReview['review']['notes'][number];

export type ReviewGap = InspectionReview['review']['missing'][number];

export type NoteDrafts = Partial<Record<string, string>>;
