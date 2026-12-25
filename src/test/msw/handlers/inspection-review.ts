import { http, HttpResponse } from 'msw';
import { z } from 'zod';
import type { InspectionReview, ReviewListItem } from '@/features/inspection-review';
import type { Database } from '@/lib/supabase/database.types';
import { buildReviewDetail, buildReviewListItem } from '@/test/factories/inspection-review';
import { postgrestRows } from '@/test/msw/postgrest-rows';
import { supabaseUrl } from '../supabase-url';
import { workspaceCategories, workspaceQuestions } from './field-inspection';

const signRequestSchema = z.object({ paths: z.array(z.string()) });

const listRequestSchema = z.object({ p_review_status: z.string(), p_offset: z.number() });

export const REVIEW_PHOTO = {
  id: 'rm1',
  question_id: 'wq1',
  kind: 'photo',
  path: 'd1000000-0000-4000-8000-000000000001/question/photo-1.webp',
  created_at: '2026-12-20T09:00:00.000Z',
} as const;

const REVIEW_CONSENT = {
  language: 'ro',
  signer_name: 'Ion Țurcanu',
  signer_role: 'owner',
  signed_at: '2026-12-20T08:05:00.000Z',
  sections_snapshot: [
    { title: 'Accesul în locuință', text: 'Text semnat', check: 'Sunt de acord.', accepted: true },
  ],
};

type CleanupStatus =
  Database['public']['Functions']['admin_unused_inspection_file_status']['Returns'][number];

export function cleanupStatusHandler(status?: Partial<CleanupStatus>) {
  return http.post(supabaseUrl('/rest/v1/rpc/admin_unused_inspection_file_status'), () =>
    HttpResponse.json(
      status
        ? [
            {
              is_paused: false,
              switched_at: '2026-12-20T09:00:00.000Z',
              overdue_count: 0,
              ...status,
            },
          ]
        : [],
    ),
  );
}

export function reviewListHandlers(items: readonly ReviewListItem[] = [buildReviewListItem()]) {
  const count = (status: string) => items.filter((item) => item.review_status === status).length;
  return [
    cleanupStatusHandler(),
    http.post(supabaseUrl('/rest/v1/rpc/admin_inspection_review_counts'), () =>
      HttpResponse.json([
        {
          submitted: count('submitted'),
          changes_requested: count('changes_requested'),
          approved: count('approved'),
        },
      ]),
    ),
    http.post(supabaseUrl('/rest/v1/rpc/admin_inspection_reviews'), async ({ request }) => {
      const body = listRequestSchema.parse(await request.json());
      const rows = items.filter((item) => item.review_status === body.p_review_status);
      return HttpResponse.json(
        rows
          .slice(body.p_offset, body.p_offset + 20)
          .map((item) => ({ ...item, total_count: rows.length })),
      );
    }),
  ];
}

export function reviewDetailHandlers({
  getReview = () => buildReviewDetail(),
  media = [REVIEW_PHOTO],
}: {
  getReview?: () => InspectionReview['review'];
  media?: readonly object[];
} = {}) {
  return [
    http.post(supabaseUrl('/rest/v1/rpc/admin_inspection_review'), () =>
      HttpResponse.json(getReview()),
    ),
    http.get(supabaseUrl('/rest/v1/inspection_form_categories'), () =>
      HttpResponse.json(workspaceCategories),
    ),
    http.get(supabaseUrl('/rest/v1/inspection_form_questions'), () =>
      HttpResponse.json(workspaceQuestions),
    ),
    http.get(supabaseUrl('/rest/v1/inspection_answers'), () =>
      HttpResponse.json([
        { question_id: 'wq1', answer: 'problem', note: 'Fisură lungă lângă geam' },
        { question_id: 'wq2', answer: 'not_applicable', note: '' },
      ]),
    ),
    http.get(supabaseUrl('/rest/v1/inspection_media'), () => HttpResponse.json(media)),
    http.get(supabaseUrl('/rest/v1/inspection_consents'), ({ request }) =>
      postgrestRows(request, [
        new URL(request.url).searchParams.get('select') === 'signature_path'
          ? { signature_path: 'd1/signature/s.png' }
          : REVIEW_CONSENT,
      ]),
    ),
    http.post(supabaseUrl('/storage/v1/object/sign/inspection-media'), async ({ request }) => {
      const { paths } = signRequestSchema.parse(await request.json());
      return HttpResponse.json(
        paths.map((path) =>
          path.includes('gone')
            ? {
                path,
                signedURL: null,
                error: 'Either the object does not exist or you do not have access to it',
              }
            : { path, signedURL: `/object/sign/inspection-media/${path}?token=t`, error: null },
        ),
      );
    }),
  ];
}
