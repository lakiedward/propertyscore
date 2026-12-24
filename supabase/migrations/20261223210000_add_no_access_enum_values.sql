alter type public.inspection_status add value 'awaiting_reschedule';

alter type public.inspection_event_kind add value 'access_reported';
alter type public.inspection_event_kind add value 'access_report_withdrawn';
alter type public.inspection_event_kind add value 'access_report_dismissed';
alter type public.inspection_event_kind add value 'visit_resolved';
alter type public.inspection_event_kind add value 'visit_corrected';
alter type public.inspection_event_kind add value 'client_informed';

alter type public.inspection_cancel_code add value 'no_access';
alter type public.inspection_cancel_code add value 'no_answer';
