import { signInspectionFiles } from '@/features/field-inspection';
import { AppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase/client';
import { toAppError } from '@/lib/supabase/errors';
import { consentSnapshotSchema, reviewDetailSchema } from '../inspection-review.schemas';
import type { ReviewCounts, ReviewListItem, ReviewTab } from '../inspection-review.types';

export const REVIEW_PAGE_SIZE = 20;

const CATEGORY_COLUMNS = 'id, key, position, name_ro, name_en, icon, weight' as const;

const QUESTION_COLUMNS =
  'id, key, category_id, position, text_ro, text_en, required_media' as const;

const ANSWER_COLUMNS = 'question_id, answer, note' as const;

const MEDIA_COLUMNS = 'id, question_id, kind, path, created_at' as const;

const CONSENT_COLUMNS = 'language, signer_name, signer_role, signed_at, sections_snapshot' as const;

const SIGNATURE_COLUMNS = 'signature_path' as const;

export async function getReviewCounts(): Promise<ReviewCounts> {
  const { data, error } = await supabase.rpc('admin_inspection_review_counts');
  if (error) throw toAppError(error);
  return data[0] ?? { submitted: 0, changes_requested: 0, approved: 0 };
}

export async function listInspectionReviews(tab: ReviewTab, page = 0) {
  const { data, error } = await supabase.rpc('admin_inspection_reviews', {
    p_review_status: tab,
    p_limit: REVIEW_PAGE_SIZE,
    p_offset: page * REVIEW_PAGE_SIZE,
  });
  if (error) throw toAppError(error);
  const items: ReviewListItem[] = data;
  return { items, total: data[0]?.total_count ?? 0 };
}

export async function getInspectionReview(inspectionId: string) {
  const { data, error } = await supabase.rpc('admin_inspection_review', {
    p_inspection_id: inspectionId,
  });
  if (error) throw toAppError(error);
  const review = reviewDetailSchema.parse(data);

  const [categories, questions, answers, media, consent] = await Promise.all([
    supabase
      .from('inspection_form_categories')
      .select(CATEGORY_COLUMNS)
      .eq('form_version_id', review.form_version_id)
      .order('position'),
    supabase
      .from('inspection_form_questions')
      .select(QUESTION_COLUMNS)
      .eq('form_version_id', review.form_version_id)
      .order('position'),
    supabase.from('inspection_answers').select(ANSWER_COLUMNS).eq('inspection_id', inspectionId),
    supabase
      .from('inspection_media')
      .select(MEDIA_COLUMNS)
      .eq('inspection_id', inspectionId)
      .order('created_at'),
    supabase
      .from('inspection_consents')
      .select(CONSENT_COLUMNS)
      .eq('inspection_id', inspectionId)
      .maybeSingle(),
  ]);
  for (const result of [categories, questions, answers, media, consent]) {
    if (result.error) throw toAppError(result.error);
  }

  return {
    review,
    categories: categories.data ?? [],
    questions: questions.data ?? [],
    answers: answers.data ?? [],
    media: media.data ?? [],
    consent: consent.data
      ? { ...consent.data, sections: consentSnapshotSchema.parse(consent.data.sections_snapshot) }
      : null,
  };
}

export async function getSignatureUrl(inspectionId: string) {
  const { data, error } = await supabase
    .from('inspection_consents')
    .select(SIGNATURE_COLUMNS)
    .eq('inspection_id', inspectionId)
    .single();
  if (error) throw toAppError(error);
  const urls: Partial<Record<string, string>> = await signInspectionFiles([data.signature_path]);
  const url = urls[data.signature_path];
  if (!url) {
    throw new AppError('not_found', 'The signature file could not be signed');
  }
  return url;
}

export async function getCleanupStatus() {
  const { data, error } = await supabase.rpc('admin_unused_inspection_file_status');
  if (error) throw toAppError(error);
  return data[0] ?? null;
}

export async function requestInspectionChanges(input: {
  inspectionId: string;
  reviewVersion: number;
  notes: { question_id: string | null; body: string }[];
}) {
  const { error } = await supabase.rpc('request_inspection_changes', {
    p_inspection_id: input.inspectionId,
    p_review_version: input.reviewVersion,
    p_notes: input.notes,
  });
  if (error) throw toAppError(error);
}

export async function withdrawInspectionChanges(input: {
  inspectionId: string;
  reviewVersion: number;
}) {
  const { error } = await supabase.rpc('withdraw_inspection_changes', {
    p_inspection_id: input.inspectionId,
    p_review_version: input.reviewVersion,
  });
  if (error) throw toAppError(error);
}

export async function approveInspection(input: {
  inspectionId: string;
  reviewVersion: number;
  isContentChecked: boolean;
}) {
  const { error } = await supabase.rpc('approve_inspection', {
    p_inspection_id: input.inspectionId,
    p_review_version: input.reviewVersion,
    p_is_content_checked: input.isContentChecked,
  });
  if (error) throw toAppError(error);
}
