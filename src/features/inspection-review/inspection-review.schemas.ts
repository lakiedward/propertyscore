import { z } from 'zod';
import { messageKey } from '@/i18n/validation';
import { REVIEW_TABS } from './inspection-review.types';

export const REVIEW_NOTE_MAX = 1000;

export const reviewListSearchSchema = z.object({
  tab: z.enum(REVIEW_TABS).default('submitted').catch('submitted'),
});

export const reviewDetailSearchSchema = z.object({
  tab: z.enum(REVIEW_TABS).optional().catch(undefined),
});

export const reviewDetailSchema = z.object({
  id: z.string(),
  number: z.number(),
  review_status: z.enum(REVIEW_TABS),
  review_version: z.number(),
  form_version_id: z.string(),
  starts_at: z.string(),
  submitted_at: z.string(),
  resubmitted_at: z.string().nullable(),
  changes_requested_at: z.string().nullable(),
  approved_at: z.string().nullable(),
  client_name: z.string().nullable(),
  inspector_name: z.string().nullable(),
  inspector_phone: z.string().nullish(),
  is_inspector_active: z.boolean(),
  approved_by_name: z.string().nullable(),
  completion_confirmed_by: z.string().nullable(),
  property: z.object({
    address_text: z.string(),
    city_name: z.string(),
    area_m2: z.number(),
    floor: z.number().nullable(),
    building_floors: z.number().nullable(),
    year_built: z.number().nullable(),
  }),
  score: z.number().nullable(),
  categories: z.array(
    z.object({
      category_id: z.string(),
      answered: z.number(),
      total: z.number(),
      score: z.number().nullable(),
    }),
  ),
  problem_count: z.number(),
  not_applicable_count: z.number(),
  missing: z.array(
    z.object({ question_id: z.string(), missing: z.enum(['answer', 'photo', 'video']) }),
  ),
  changed_question_ids: z.array(z.string()),
  notes: z.array(
    z.object({
      id: z.string(),
      question_id: z.string().nullable(),
      round: z.number(),
      body: z.string(),
      author_name: z.string().nullable(),
      created_at: z.string(),
    }),
  ),
});

export const approveFormSchema = z.object({
  isContentChecked: z
    .boolean()
    .refine((value) => value, messageKey('common:errors.reasons.content_check_required')),
});

export type ApproveFormValues = z.infer<typeof approveFormSchema>;

export const consentSnapshotSchema = z.array(
  z.object({ title: z.string(), text: z.string(), check: z.string(), accepted: z.boolean() }),
);

export const noteDraftsSchema = z.record(z.string(), z.string());
