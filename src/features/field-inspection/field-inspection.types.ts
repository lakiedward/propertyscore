import { Constants, type Database, type Enums } from '@/lib/supabase/database.types';
import type { NullableColumns } from '@/lib/supabase/nullable-columns';
import type { getProgress, getWorkspace, getWorkspaceContent } from './api/field-inspection.api';

export type InspectionAnswer = Enums<'inspection_answer'>;

export const INSPECTION_ANSWERS = Constants.public.Enums.inspection_answer;

export type InspectionMediaKind = Enums<'inspection_media_kind'>;

type WorkspaceRow = Database['public']['Functions']['inspector_workspace']['Returns'][number];

export type WorkspaceInspection = NullableColumns<
  WorkspaceRow,
  | 'started_at'
  | 'submitted_at'
  | 'changes_requested_at'
  | 'approved_at'
  | 'arrival_recorded_at'
  | 'arrived_at'
  | 'call_times'
  | 'access_reported_at'
  | 'access_reason'
  | 'score'
  | 'form_version_id'
  | 'consent_version_id'
  | 'floor'
  | 'building_floors'
  | 'year_built'
  | 'inspector_name'
>;

export type WorkspaceState = Awaited<ReturnType<typeof getWorkspace>>;

type WorkspaceContent = Awaited<ReturnType<typeof getWorkspaceContent>>;

export type Workspace = WorkspaceState & WorkspaceContent;

export type WorkspaceCategory = Workspace['categories'][number];

export type WorkspaceQuestion = Workspace['questions'][number];

export type WorkspaceAnswer = Workspace['answers'][number];

export type WorkspaceMedia = Workspace['media'][number];

export type WorkspaceReviewNote = Workspace['reviewNotes'][number];

export type UnsavedAnswer = {
  answer: InspectionAnswer | null;
  note: string;
  isNoteUnsaved: boolean;
  hasFailed: boolean;
  isChangedElsewhere: boolean;
  refusedAt: number;
  baseVersion: number;
  changeId: number;
  requestedAt: string | null;
};

export type UnsavedAnswers = Partial<Record<string, UnsavedAnswer>>;

export type LostChanges = Partial<Record<string, number>>;

export const VISIT_OUTCOMES = [
  'assigned',
  'cancelled_by_client',
  'closed_by_office',
  'consent_refused',
  'no_longer_assigned',
] as const;

export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];

export type InspectionAccess = { isGone: boolean; hasLostChanges: boolean };

export type HistoryItem = Database['public']['Functions']['inspector_history']['Returns'][number];

export type Progress = Awaited<ReturnType<typeof getProgress>>;

export type SendCheck =
  | { status: 'ready'; score: number | null }
  | { status: 'changed'; from: number | null; to: number | null }
  | { status: 'incomplete' }
  | { status: 'requestChanged' }
  | { status: 'requestUnread' }
  | { status: 'unread' };

export type SendResult = { status: 'sent' } | SendCheck;

export type CategoryProgress = Progress['categories'][number];

export const CONSENT_SECTION = 'consent';

export const HISTORY_PAGE_SIZE = 20;

export const PHOTO_MAX_EDGE = 1920;

export const PHOTO_THUMB_MAX_EDGE = 240;

export const VIDEO_MAX_BYTES = 52_428_800;

export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
