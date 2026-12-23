revoke select on public.inspections from authenticated;
grant select (
  id,
  number,
  property_id,
  requested_by,
  inspector_id,
  status,
  starts_at,
  ends_at,
  access_mode,
  access_name,
  access_phone,
  access_tags,
  access_notes,
  partner_code,
  payment_method,
  payment_status,
  price,
  currency,
  assigned_at,
  cancelled_at,
  cancelled_by,
  cancel_reason,
  form_version_id,
  consent_version_id,
  started_at,
  submitted_at,
  created_at
) on public.inspections to authenticated;

comment on column public.inspections.score is 'Computed at submission. Not readable by authenticated: a client could read it before an admin approves the inspection. Inspectors and admins receive it through RPCs.';
comment on column public.inspections.category_scores is 'Computed at submission. Not readable by authenticated, like score.';
comment on column public.inspections.completion_confirmed_by is 'Name typed at submission. Not readable by authenticated.';
comment on column public.inspections.updated_at is 'Not readable by authenticated: it would show a client when the internal review touched the inspection.';

drop policy "Inspection history is readable by whoever can read the inspection" on public.inspection_events;
revoke select on public.inspection_events from authenticated;

comment on table public.inspection_events is 'Append-only history of an inspection, with internal details such as the score. Server-only: read through public.inspection_history, which hides the details and the internal events from the client.';

create or replace function public.inspection_history(p_inspection_id uuid)
returns table (
  kind public.inspection_event_kind,
  actor_name text,
  details jsonb,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    events.kind,
    actor.full_name,
    case when viewer.is_admin then events.details else '{}'::jsonb end,
    events.created_at
  from public.inspection_events as events
  join public.inspections on inspections.id = events.inspection_id
  cross join lateral (
    select private.has_role('admin')
      and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid())) as is_admin
  ) as viewer
  left join public.profiles as actor on actor.id = events.actor_id
  where events.inspection_id = p_inspection_id
    and (
      viewer.is_admin
      or (
        inspections.requested_by = (select auth.uid())
        and events.kind in ('booked', 'rescheduled', 'assigned', 'unassigned', 'cancelled', 'started', 'submitted')
      )
    )
  order by events.created_at;
$$;

comment on function public.inspection_history(uuid) is 'History of an inspection. Admins of the same test group get every event with its details. The client gets only the listed kinds, with empty details, so a new internal kind stays hidden until it is added here.';
