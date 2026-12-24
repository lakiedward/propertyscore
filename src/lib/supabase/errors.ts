import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
  isAuthError,
} from '@supabase/supabase-js';
import { AppError, isAppError, type AppErrorCode, type AppErrorReason } from '@/lib/errors';

const POSTGREST_CODES: Readonly<Record<string, AppErrorCode>> = {
  PGRST116: 'not_found',
  PGRST301: 'unauthenticated',
  PGRST303: 'unauthenticated',
  '23505': 'conflict',
  '23503': 'conflict',
  '42501': 'forbidden',
  '23502': 'validation',
  '23514': 'validation',
  '22P02': 'validation',
  P0001: 'validation',
};

export const EXPIRED_LINK_CODES: readonly string[] = [
  'otp_expired',
  'flow_state_expired',
  'flow_state_not_found',
];

const AUTH_REASONS: Readonly<Record<string, AppErrorReason>> = {
  ...Object.fromEntries(EXPIRED_LINK_CODES.map((code) => [code, 'link_expired' as const])),
  invalid_credentials: 'invalid_credentials',
  email_not_confirmed: 'email_not_confirmed',
  user_already_exists: 'user_already_exists',
  email_exists: 'user_already_exists',
  weak_password: 'weak_password',
  same_password: 'same_password',
  captcha_failed: 'captcha_failed',
  over_request_rate_limit: 'rate_limited',
  over_email_send_rate_limit: 'rate_limited',
  current_password_invalid: 'current_password_invalid',
  current_password_required: 'current_password_required',
  reauthentication_needed: 'reauthentication_needed',
  user_banned: 'account_blocked',
};

const AUTH_FIELDS: Readonly<Partial<Record<AppErrorReason, string>>> = {
  user_already_exists: 'email',
  weak_password: 'password',
  same_password: 'password',
  current_password_invalid: 'currentPassword',
  current_password_required: 'currentPassword',
};

const RPC_REASONS: Readonly<Record<string, AppErrorReason>> = {
  invalid_password: 'invalid_password',
  email_mismatch: 'email_mismatch',
  last_admin: 'last_admin',
  rate_limited: 'rate_limited',
  reauthentication_needed: 'reauthentication_needed',
  listing_not_found: 'listing_not_found',
  listing_already_pending: 'listing_already_pending',
  listing_blocked: 'listing_blocked',
  listing_invalid_transition: 'listing_invalid_transition',
  listing_incomplete: 'listing_incomplete',
  listing_not_pending: 'listing_not_pending',
  listing_photo_limit: 'listing_photo_limit',
  listing_photos_changed: 'listing_photos_changed',
  decision_reason_invalid: 'decision_reason_invalid',
  decision_message_required: 'decision_message_required',
  decision_message_too_long: 'decision_message_too_long',
  favorite_limit_reached: 'favorite_limit_reached',
  outside_coverage: 'outside_coverage',
  city_not_found: 'city_not_found',
  cancel_reason_required: 'cancel_reason_required',
  cancel_reason_too_long: 'cancel_reason_too_long',
  inspection_time_passed: 'inspection_time_passed',
  access_report_invalid: 'access_report_invalid',
  access_wait_not_over: 'access_wait_not_over',
  access_report_active: 'access_report_active',
  access_report_missing: 'access_report_missing',
  access_report_changed: 'access_report_changed',
  visit_outcome_invalid: 'visit_outcome_invalid',
  early_start_not_agreed: 'early_start_not_agreed',
  inspection_not_missed: 'inspection_not_missed',
  missed_code_invalid: 'missed_code_invalid',
  signature_not_removed: 'signature_not_removed',
  media_path_taken: 'media_path_taken',
  slot_taken: 'slot_taken',
  invalid_access: 'invalid_access',
  property_invalid: 'property_invalid',
  inspection_locked: 'inspection_locked',
  reschedule_already_used: 'reschedule_already_used',
  reschedule_too_late: 'reschedule_too_late',
  inspection_not_found: 'inspection_not_found',
  wrong_city: 'wrong_city',
  inspector_unavailable: 'inspector_unavailable',
  inspector_busy: 'inspector_busy',
  availability_invalid: 'availability_invalid',
  inspector_not_found: 'inspector_not_found',
  cannot_block_self: 'cannot_block_self',
  cannot_block_admin: 'cannot_block_admin',
  block_reason_invalid: 'block_reason_invalid',
  user_not_found: 'user_not_found',
  user_not_blocked: 'user_not_blocked',
  user_blocked: 'user_blocked',
  admin_inspector_conflict: 'admin_inspector_conflict',
  consent_item_invalid: 'consent_item_invalid',
  media_type_invalid: 'media_type_invalid',
  inspector_has_open_inspection: 'inspector_has_open_inspection',
  inspection_not_startable: 'inspection_not_startable',
  consent_incomplete: 'consent_incomplete',
  signature_missing: 'signature_missing',
  form_not_published: 'form_not_published',
  inspection_not_in_progress: 'inspection_not_in_progress',
  question_not_in_form: 'question_not_in_form',
  note_too_long: 'note_too_long',
  media_missing: 'media_missing',
  media_limit_reached: 'media_limit_reached',
  owner_name_required: 'owner_name_required',
  inspection_incomplete: 'inspection_incomplete',
  inspection_review_changed: 'inspection_review_changed',
  inspection_changes_not_requested: 'inspection_changes_not_requested',
  answer_save_outdated: 'answer_save_outdated',
  answer_changed_elsewhere: 'answer_changed_elsewhere',
  review_request_changed: 'review_request_changed',
  inspector_not_active: 'inspector_not_active',
  content_check_required: 'content_check_required',
  review_notes_invalid: 'review_notes_invalid',
  form_draft_exists: 'form_draft_exists',
  form_not_draft: 'form_not_draft',
  form_items_changed: 'form_items_changed',
  form_weights_invalid: 'form_weights_invalid',
  form_question_weights_invalid: 'form_question_weights_invalid',
  form_category_empty: 'form_category_empty',
  form_question_empty: 'form_question_empty',
  form_translation_missing: 'form_translation_missing',
  form_item_invalid: 'form_item_invalid',
  form_item_not_found: 'form_item_not_found',
  consent_draft_exists: 'consent_draft_exists',
  consent_not_draft: 'consent_not_draft',
  consent_translation_missing: 'consent_translation_missing',
  consent_empty: 'consent_empty',
  consent_item_not_found: 'consent_item_not_found',
  version_not_found: 'version_not_found',
  version_not_archived: 'version_not_archived',
  version_in_use: 'version_in_use',
};

const RPC_FIELDS: Readonly<Partial<Record<AppErrorReason, string>>> = {
  invalid_password: 'confirmation',
  email_mismatch: 'confirmation',
  decision_reason_invalid: 'reasons',
  decision_message_required: 'message',
  decision_message_too_long: 'message',
  owner_name_required: 'ownerName',
  note_too_long: 'note',
  cancel_reason_required: 'reason',
  cancel_reason_too_long: 'reason',
};

const CHECK_CONSTRAINTS: Readonly<Record<string, { reason: AppErrorReason; field: string }>> = {
  listings_floor_within_building: { reason: 'listing_floor_above_building', field: 'floor' },
};

const CHECKED_TABLES = ['listings'] as const;

const COLUMN_FIELDS: Readonly<Record<string, string>> = {
  latitude: 'pin',
  longitude: 'pin',
};

function checkConstraintField(constraint: string): string | undefined {
  for (const table of CHECKED_TABLES) {
    const prefix = `${table}_`;
    if (constraint.startsWith(prefix) && constraint.endsWith('_check')) {
      const column = constraint.slice(prefix.length, -'_check'.length);
      return COLUMN_FIELDS[column] ?? column;
    }
  }
  return undefined;
}

function fromCheckViolation(error: PostgrestLikeError): AppError | undefined {
  const constraint = /check constraint "([^"]+)"/u.exec(error.message)?.[1];
  if (!constraint) {
    return undefined;
  }
  const known = CHECK_CONSTRAINTS[constraint];
  if (known) {
    return new AppError('validation', error.message, { cause: error, ...known });
  }
  const field = checkConstraintField(constraint);
  return field
    ? new AppError('validation', error.message, {
        cause: error,
        reason: 'value_out_of_range',
        field,
      })
    : undefined;
}

const AUTH_UNAUTHENTICATED = new Set([
  'session_not_found',
  'session_expired',
  'refresh_token_not_found',
  'refresh_token_already_used',
  'bad_jwt',
  'no_authorization',
]);

type PostgrestLikeError = {
  code: string;
  message: string;
  details: unknown;
};

function isPostgrestLikeError(error: unknown): error is PostgrestLikeError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string' &&
    'details' in error
  );
}

function isNetworkFailure(message: string): boolean {
  return /failed to fetch|network ?error|load failed|fetch failed|timeouterror/i.test(message);
}

function fromAuthError(error: {
  code?: string | undefined;
  status?: number | undefined;
  message: string;
}) {
  const code = error.code ?? '';
  const reason = AUTH_REASONS[code];
  if (reason) {
    const appCode: AppErrorCode = reason === 'rate_limited' ? 'unknown' : 'validation';
    return new AppError(appCode, error.message, {
      cause: error,
      reason,
      field: AUTH_FIELDS[reason],
    });
  }
  if (AUTH_UNAUTHENTICATED.has(code) || error.status === 401) {
    return new AppError('unauthenticated', error.message, { cause: error });
  }
  if (error.status === 0 || isNetworkFailure(error.message)) {
    return new AppError('network', error.message, { cause: error });
  }
  if (error.status === 403) {
    return new AppError('forbidden', error.message, { cause: error });
  }
  return new AppError('unknown', error.message, { cause: error });
}

function fromPostgrestError(
  error: PostgrestLikeError,
  rpcReasons: ReadonlyMap<string, AppErrorReason> | undefined,
) {
  const checkViolation = error.code === '23514' ? fromCheckViolation(error) : undefined;
  if (checkViolation) {
    return checkViolation;
  }
  const reason =
    error.code === 'P0001'
      ? (rpcReasons?.get(error.message) ?? RPC_REASONS[error.message])
      : undefined;
  if (reason) {
    return new AppError('validation', error.message, {
      cause: error,
      reason,
      field: RPC_FIELDS[reason],
    });
  }
  const code = POSTGREST_CODES[error.code];
  if (code) {
    return new AppError(code, error.message, { cause: error });
  }
  if (isNetworkFailure(error.message)) {
    return new AppError('network', error.message, { cause: error });
  }
  return new AppError('unknown', error.message, { cause: error });
}

const FUNCTION_STATUS_CODES: Readonly<Record<number, AppErrorCode>> = {
  400: 'validation',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
};

function functionResponseStatus(error: FunctionsHttpError): number | undefined {
  const context: unknown = error.context;
  return context instanceof Response ? context.status : undefined;
}

function fromFunctionsError(error: FunctionsHttpError | FunctionsFetchError | FunctionsRelayError) {
  if (error instanceof FunctionsHttpError) {
    const status = functionResponseStatus(error);
    const code = status === undefined ? undefined : FUNCTION_STATUS_CODES[status];
    return new AppError(code ?? 'unknown', error.message, { cause: error });
  }
  if (error instanceof FunctionsFetchError) {
    return new AppError('network', error.message, { cause: error });
  }
  return new AppError('unknown', error.message, { cause: error });
}

export function toAppError(
  error: unknown,
  rpcReasons?: ReadonlyMap<string, AppErrorReason>,
): AppError {
  if (isAppError(error)) {
    return error;
  }
  if (isAuthError(error)) {
    return fromAuthError(error);
  }
  if (isPostgrestLikeError(error)) {
    return fromPostgrestError(error, rpcReasons);
  }
  if (
    error instanceof FunctionsHttpError ||
    error instanceof FunctionsFetchError ||
    error instanceof FunctionsRelayError
  ) {
    return fromFunctionsError(error);
  }
  if (error instanceof Error) {
    const code: AppErrorCode = isNetworkFailure(error.message) ? 'network' : 'unknown';
    return new AppError(code, error.message, { cause: error });
  }
  return new AppError('unknown', 'Unknown error', { cause: error });
}
