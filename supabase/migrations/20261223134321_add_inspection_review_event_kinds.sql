alter type public.inspection_event_kind add value if not exists 'changes_requested';

alter type public.inspection_event_kind add value if not exists 'changes_withdrawn';

alter type public.inspection_event_kind add value if not exists 'resubmitted';

alter type public.inspection_event_kind add value if not exists 'approved';
