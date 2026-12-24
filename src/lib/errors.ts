export type AppErrorCode =
  'unauthenticated' | 'forbidden' | 'not_found' | 'conflict' | 'validation' | 'network' | 'unknown';

export type AppErrorReason =
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'user_already_exists'
  | 'weak_password'
  | 'same_password'
  | 'captcha_failed'
  | 'rate_limited'
  | 'current_password_invalid'
  | 'current_password_required'
  | 'reauthentication_needed'
  | 'link_expired'
  | 'invalid_password'
  | 'email_mismatch'
  | 'last_admin'
  | 'address_invalid'
  | 'location_invalid'
  | 'smartCheckOutsideCoverage'
  | 'no_ready_snapshot'
  | 'report_not_retryable'
  | 'account_not_found'
  | 'payment_required'
  | 'listing_not_found'
  | 'listing_already_pending'
  | 'listing_blocked'
  | 'listing_invalid_transition'
  | 'listing_incomplete'
  | 'listing_not_pending'
  | 'listing_photo_limit'
  | 'listing_photos_changed'
  | 'decision_reason_invalid'
  | 'decision_message_required'
  | 'decision_message_too_long'
  | 'listing_floor_above_building'
  | 'value_out_of_range'
  | 'favorite_limit_reached'
  | 'outside_coverage'
  | 'city_not_found'
  | 'cancel_reason_required'
  | 'cancel_reason_too_long'
  | 'inspection_time_passed'
  | 'access_report_invalid'
  | 'access_wait_not_over'
  | 'access_report_active'
  | 'access_report_missing'
  | 'access_report_changed'
  | 'visit_outcome_invalid'
  | 'early_start_not_agreed'
  | 'inspection_not_missed'
  | 'missed_code_invalid'
  | 'signature_not_removed'
  | 'media_path_taken'
  | 'slot_taken'
  | 'invalid_access'
  | 'property_invalid'
  | 'inspection_locked'
  | 'reschedule_already_used'
  | 'reschedule_too_late'
  | 'inspection_not_found'
  | 'wrong_city'
  | 'inspector_unavailable'
  | 'inspector_busy'
  | 'availability_invalid'
  | 'inspector_not_found'
  | 'cannot_block_self'
  | 'cannot_block_admin'
  | 'block_reason_invalid'
  | 'user_not_found'
  | 'user_not_blocked'
  | 'user_blocked'
  | 'admin_inspector_conflict'
  | 'consent_item_invalid'
  | 'media_type_invalid'
  | 'inspector_has_open_inspection'
  | 'inspection_not_startable'
  | 'consent_incomplete'
  | 'signature_missing'
  | 'form_not_published'
  | 'inspection_not_in_progress'
  | 'question_not_in_form'
  | 'note_too_long'
  | 'media_missing'
  | 'media_limit_reached'
  | 'owner_name_required'
  | 'inspection_incomplete'
  | 'inspection_review_changed'
  | 'inspection_changes_not_requested'
  | 'answer_save_outdated'
  | 'answer_changed_elsewhere'
  | 'review_request_changed'
  | 'inspector_not_active'
  | 'content_check_required'
  | 'review_notes_invalid'
  | 'form_draft_exists'
  | 'form_not_draft'
  | 'form_items_changed'
  | 'form_weights_invalid'
  | 'form_question_weights_invalid'
  | 'form_category_empty'
  | 'form_question_empty'
  | 'form_translation_missing'
  | 'form_item_invalid'
  | 'form_item_not_found'
  | 'consent_draft_exists'
  | 'consent_not_draft'
  | 'consent_translation_missing'
  | 'consent_empty'
  | 'consent_item_not_found'
  | 'version_not_found'
  | 'version_not_archived'
  | 'version_in_use'
  | 'account_blocked';

type AppErrorOptions = {
  cause?: unknown;
  field?: string;
  reason?: AppErrorReason;
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly field: string | undefined;
  readonly reason: AppErrorReason | undefined;

  constructor(code: AppErrorCode, message: string, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.field = options.field;
    this.reason = options.reason;
  }
}

const EXPECTED_CODES: readonly AppErrorCode[] = [
  'unauthenticated',
  'forbidden',
  'not_found',
  'conflict',
  'validation',
];

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function isExpectedError(error: unknown): boolean {
  return isAppError(error) && EXPECTED_CODES.includes(error.code);
}
