create type public.inspection_cancel_code as enum (
  'client_cancelled',
  'cancelled_by_admin',
  'account_blocked',
  'consent_refused',
  'abandoned',
  'client_declined',
  'inspector_missed',
  'no_inspector',
  'other'
);

comment on type public.inspection_cancel_code is 'Why a visit was cancelled or did not take place. Extended with new values, such as no access; private.is_missed_visit_code says which ones an admin picks for a missed visit.';

alter table public.inspections add column cancel_code public.inspection_cancel_code;

comment on column public.inspections.cancel_code is 'Not readable by authenticated: admins receive it through admin_cancelled_inspections.';

update public.inspections
set cancel_code = case
  when exists (
    select 1 from public.inspection_events as events
    where events.inspection_id = inspections.id
      and events.kind = 'cancelled'
      and events.details ->> 'reason' = 'account_blocked'
  ) then 'account_blocked'
  when cancelled_by = requested_by then 'client_cancelled'
  else 'cancelled_by_admin'
end::public.inspection_cancel_code
where status = 'cancelled';

alter table public.inspections
  add constraint inspections_cancel_code_check check (cancel_code is null or status = 'cancelled');

create function private.trim_text(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(p_text, '^[\s\u00a0\u200b\ufeff]+|[\s\u00a0\u200b\ufeff]+$', '', 'g'), '');
$$;

comment on function private.trim_text(text) is 'Cuts every kind of space from both ends, new lines and tabs included, and gives null when nothing is left.';

revoke execute on function private.trim_text(text) from public, anon, authenticated;

create function private.is_missed_visit_code(p_code public.inspection_cancel_code, p_is_cancelled boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_code in ('inspector_missed', 'no_inspector', 'other')
    or (p_is_cancelled and p_code = 'client_declined');
$$;

comment on function private.is_missed_visit_code(public.inspection_cancel_code, boolean) is 'The codes an admin may pick for a visit that did not take place. A client who gave up can only be cancelled, not moved.';

revoke execute on function private.is_missed_visit_code(public.inspection_cancel_code, boolean) from public, anon, authenticated;

create function private.assigned_inspector_of(p_inspection_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    inspections.inspector_id,
    (
      select case
        when events.kind = 'rescheduled' then null
        else coalesce(events.details ->> 'previous_inspector_id', events.details ->> 'inspector_id')::uuid
      end
      from public.inspection_events as events
      where events.inspection_id = inspections.id
        and (
          (events.kind = 'assigned' and events.details ? 'inspector_id')
          or (events.kind = 'unassigned' and events.details ? 'inspector_id')
          or (events.kind = 'cancelled' and events.details ->> 'previous_inspector_id' is not null)
          or (events.kind = 'rescheduled' and events.details ->> 'kept_inspector' = 'false')
        )
      order by events.created_at desc, events.id desc
      limit 1
    )
  )
  from public.inspections
  where inspections.id = p_inspection_id;
$$;

comment on function private.assigned_inspector_of(uuid) is 'The inspector of a visit, or the last one it had on its current day when it lost the inspector or was cancelled.';

revoke execute on function private.assigned_inspector_of(uuid) from public, anon, authenticated;

create or replace function private.release_inspector_visits(
  p_inspector_id uuid,
  p_reason text,
  p_keep_city_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := nullif((select auth.uid()), p_inspector_id);
begin
  with released as (
    update public.inspections
    set status = 'scheduled', inspector_id = null, assigned_at = null
    where inspections.inspector_id = p_inspector_id
      and inspections.status = 'inspector_assigned'
      and (
        p_keep_city_id is null
        or exists (
          select 1 from public.properties
          where properties.id = inspections.property_id
            and properties.city_id <> p_keep_city_id
        )
      )
    returning inspections.id
  )
  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  select released.id, 'unassigned', actor, jsonb_build_object('reason', p_reason, 'inspector_id', p_inspector_id)
  from released;
end;
$$;

create or replace function private.lock_assigned_inspection(p_inspection_id uuid)
returns public.inspections
language plpgsql
security definer
set search_path = ''
as $$
declare
  found public.inspections;
begin
  if (select auth.uid()) is null or not private.has_role('inspector')
    or not private.is_active_inspector((select auth.uid())) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  select * into found from public.inspections where inspections.id = p_inspection_id for update;
  if found.id is null or found.inspector_id is distinct from (select auth.uid()) then
    raise exception using errcode = 'P0001', message = 'inspection_not_found';
  end if;
  return found;
end;
$$;

create or replace function private.can_change_question_files(p_inspection_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('inspector') and private.is_active_inspector((select auth.uid())) and exists (
    select 1 from public.inspections
    where inspections.id::text = p_inspection_id
      and inspections.inspector_id = (select auth.uid())
      and private.accepts_inspection_work(inspections)
  );
$$;

create or replace function private.set_test_account(p_user_id uuid, p_is_test boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  listing public.listings;
begin
  perform pg_advisory_xact_lock(hashtext('propertyscore_test_account_scope'));

  if p_is_test is null then
    raise exception using errcode = '22004', message = 'test_account_flag_required';
  end if;

  perform 1 from auth.users where id = p_user_id for no key update;
  if not found then
    raise exception using errcode = 'P0001', message = 'user_not_found';
  end if;

  if private.is_test_account(p_user_id) = p_is_test then
    return;
  end if;

  if p_is_test and private.is_last_account_scope_admin(p_user_id) then
    raise exception using errcode = 'P0001', message = 'last_admin';
  end if;

  if exists (
    select 1 from public.inspections
    where (inspections.status in ('inspector_assigned', 'in_progress') or inspections.review_status = 'changes_requested')
      and inspections.inspector_id <> inspections.requested_by
      and (
        (inspections.requested_by = p_user_id and private.is_test_account(inspections.inspector_id) <> p_is_test)
        or (inspections.inspector_id = p_user_id and private.is_test_account(inspections.requested_by) <> p_is_test)
      )
  ) then
    raise exception using errcode = 'P0001', message = 'test_account_has_active_assignment';
  end if;

  lock table public.listings in share row exclusive mode;

  if p_is_test then
    insert into private.test_accounts (user_id) values (p_user_id) on conflict do nothing;
  else
    delete from private.test_accounts where user_id = p_user_id;
  end if;
  if not found then
    return;
  end if;

  for listing in
    select * from public.listings where owner_id = p_user_id and status = 'approved'
  loop
    if p_is_test then
      insert into private.listing_map_test_exclusions (listing_id) values (listing.id);
    else
      delete from private.listing_map_test_exclusions where listing_id = listing.id;
    end if;
    perform private.change_listing_map_counts(
      listing.transaction, listing.price_band, listing.county_id, listing.location_3857,
      case when p_is_test then -1 else 1 end
    );
  end loop;
end;
$$;

create or replace function public.request_inspection_changes(p_inspection_id uuid, p_review_version integer, p_notes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  v_round smallint;
begin
  target := private.lock_inspection_for_review(p_inspection_id, p_review_version, 'submitted');
  if not private.is_active_inspector(target.inspector_id) then
    raise exception using errcode = 'P0001', message = 'inspector_not_active';
  end if;
  if jsonb_typeof(p_notes) is distinct from 'array' then
    raise exception using errcode = 'P0001', message = 'review_notes_invalid';
  end if;
  if jsonb_array_length(p_notes) not between 1 and 100 or exists (
    select 1 from jsonb_array_elements(p_notes) as note
    where coalesce(char_length(private.trim_text(note ->> 'body')), 0) not between 1 and 1000
  ) then
    raise exception using errcode = 'P0001', message = 'review_notes_invalid';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_notes) as note
    where note ->> 'question_id' is not null
      and not exists (
        select 1 from public.inspection_form_questions as question
        where question.id::text = lower(note ->> 'question_id')
          and question.form_version_id = target.form_version_id
      )
  ) then
    raise exception using errcode = 'P0001', message = 'question_not_in_form';
  end if;

  select coalesce(max(round), 0) + 1 into v_round
  from public.inspection_review_notes where inspection_id = p_inspection_id;

  insert into public.inspection_review_notes (inspection_id, question_id, round, body, created_by)
  select p_inspection_id, (note ->> 'question_id')::uuid, v_round, private.trim_text(note ->> 'body'), (select auth.uid())
  from jsonb_array_elements(p_notes) as note;

  update public.inspections
  set review_status = 'changes_requested', review_version = review_version + 1, changes_requested_at = now()
  where id = p_inspection_id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    p_inspection_id,
    'changes_requested',
    (select auth.uid()),
    jsonb_build_object('round', v_round, 'notes', jsonb_array_length(p_notes))
  );
end;
$$;

alter table public.inspection_review_notes
  add constraint inspection_review_notes_body_not_blank check (body ~ '\S');

create or replace function public.assign_inspector(p_inspection_id uuid, p_inspector_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  target public.inspections;
  city uuid;
  inspector_city uuid;
  works boolean;
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  target := private.lock_inspection(p_inspection_id);
  if target.status not in ('scheduled', 'inspector_assigned') then
    raise exception using errcode = 'P0001', message = 'inspection_locked';
  end if;
  if target.ends_at <= now() then
    raise exception using errcode = 'P0001', message = 'inspection_time_passed';
  end if;

  select properties.city_id into city from public.properties where properties.id = target.property_id;
  select profiles.city_id into inspector_city
  from public.inspector_profiles as profiles
  where profiles.user_id = p_inspector_id and profiles.is_active
    and private.is_test_account(profiles.user_id) = private.is_test_account(target.requested_by)
  for share;

  if inspector_city is null or inspector_city <> city then
    raise exception using errcode = 'P0001', message = 'wrong_city';
  end if;

  perform private.lock_city_schedule(city);

  select exists (
    select 1
    from public.inspector_weekly_hours as hours
    where hours.inspector_id = p_inspector_id
      and hours.weekday = extract(isodow from target.starts_at at time zone 'Europe/Bucharest')
      and hours.starts_at <= (target.starts_at at time zone 'Europe/Bucharest')::time
      and hours.ends_at >= (target.ends_at at time zone 'Europe/Bucharest')::time
  )
  and not exists (
    select 1
    from public.inspector_exceptions as exception
    where exception.inspector_id = p_inspector_id
      and exception.starts_at < target.ends_at
      and exception.ends_at > target.starts_at
  )
  into works;

  if not works then
    raise exception using errcode = 'P0001', message = 'inspector_unavailable';
  end if;

  if not private.inspector_is_free(p_inspector_id, target.starts_at, target.ends_at, target.id) then
    raise exception using errcode = 'P0001', message = 'inspector_busy';
  end if;

  update public.inspections
  set inspector_id = p_inspector_id, status = 'inspector_assigned', assigned_at = now()
  where inspections.id = target.id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    target.id,
    'assigned',
    caller,
    jsonb_build_object('inspector_id', p_inspector_id, 'previous_inspector_id', target.inspector_id)
  );
end;
$$;

create or replace function public.block_user(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  clean_reason text := nullif(btrim(p_reason), '');
  booking record;
begin
  if caller is null or not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  perform private.require_same_account_scope(p_user_id);
  if p_user_id = caller then
    raise exception using errcode = 'P0001', message = 'cannot_block_self';
  end if;
  if exists (
    select 1 from public.user_roles where user_id = p_user_id and role = 'admin'
  ) then
    raise exception using errcode = 'P0001', message = 'cannot_block_admin';
  end if;
  if clean_reason is null or char_length(clean_reason) > 300 then
    raise exception using errcode = 'P0001', message = 'block_reason_invalid';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception using errcode = 'P0001', message = 'user_not_found';
  end if;

  insert into private.user_blocks (user_id, reason, blocked_by)
  values (p_user_id, clean_reason, caller)
  on conflict (user_id) do update
  set reason = excluded.reason, blocked_by = excluded.blocked_by, blocked_at = now(), updated_at = now();

  update auth.users
  set banned_until = now() + interval '100 years'
  where id = p_user_id;

  delete from auth.sessions where user_id = p_user_id;

  perform set_config('app.account_block_switch', 'on', true);
  update public.listings
  set status = 'suspended'
  where owner_id = p_user_id and status = 'approved' and revision_of is null;
  perform set_config('app.account_block_switch', 'off', true);

  for booking in
    select inspections.id, inspections.inspector_id, properties.city_id
    from public.inspections
    join public.properties on properties.id = inspections.property_id
    where inspections.requested_by = p_user_id
      and inspections.status in ('scheduled', 'inspector_assigned')
      and inspections.starts_at > now()
  loop
    perform private.lock_city_schedule(booking.city_id);
    update public.inspections
    set
      status = 'cancelled',
      inspector_id = null,
      cancelled_at = now(),
      cancelled_by = caller,
      cancel_reason = 'Cont blocat',
      cancel_code = 'account_blocked'
    where id = booking.id;
    insert into public.inspection_events (inspection_id, kind, actor_id, details)
    values (booking.id, 'cancelled', caller, jsonb_build_object('reason', 'account_blocked', 'previous_inspector_id', booking.inspector_id));
  end loop;

  perform 1 from public.inspector_profiles where user_id = p_user_id for update;

  perform private.release_inspector_visits(p_user_id, 'inspector_blocked');

  update public.inspector_profiles set is_active = false where user_id = p_user_id;
end;
$$;

create function private.move_inspection(p_target public.inspections, p_starts_at timestamptz, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  city uuid;
  slot record;
  keeps_inspector boolean;
begin
  if not private.is_bookable_start(p_starts_at) then
    raise exception using errcode = 'P0001', message = 'slot_taken';
  end if;

  select properties.city_id into city from public.properties where properties.id = p_target.property_id;
  perform private.lock_city_schedule(city);

  keeps_inspector := p_target.inspector_id is not null and private.inspector_is_free(
    p_target.inspector_id, p_starts_at, p_starts_at + interval '2 hours', p_target.id
  );

  if not keeps_inspector then
    select * into slot from private.inspection_slot_counts(city, p_starts_at, p_target.id);
    if slot.free < 1 then
      raise exception using errcode = 'P0001', message = 'slot_taken';
    end if;
  end if;

  update public.inspections
  set
    starts_at = p_starts_at,
    ends_at = p_starts_at + interval '2 hours',
    inspector_id = case when keeps_inspector then p_target.inspector_id end,
    status = case when keeps_inspector then 'inspector_assigned' else 'scheduled' end::public.inspection_status,
    assigned_at = case when keeps_inspector then p_target.assigned_at end
  where inspections.id = p_target.id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    p_target.id,
    'rescheduled',
    (select auth.uid()),
    p_details || jsonb_build_object('from', p_target.starts_at, 'to', p_starts_at, 'kept_inspector', keeps_inspector)
  );
end;
$$;

create function private.close_inspection(
  p_target public.inspections,
  p_code public.inspection_cancel_code,
  p_reason text,
  p_details jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if char_length(p_reason) > 300 then
    raise exception using errcode = 'P0001', message = 'cancel_reason_too_long';
  end if;

  update public.inspections
  set
    status = 'cancelled',
    inspector_id = null,
    cancelled_at = now(),
    cancelled_by = (select auth.uid()),
    cancel_reason = p_reason,
    cancel_code = p_code
  where inspections.id = p_target.id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    p_target.id,
    'cancelled',
    (select auth.uid()),
    p_details || jsonb_build_object(
      'code', p_code,
      'previous_inspector_id', coalesce(p_target.inspector_id, private.assigned_inspector_of(p_target.id))
    )
  );
end;
$$;

revoke execute on function private.move_inspection(public.inspections, timestamptz, jsonb) from public, anon, authenticated;
revoke execute on function private.close_inspection(public.inspections, public.inspection_cancel_code, text, jsonb)
  from public, anon, authenticated;

create or replace function public.reschedule_inspection(p_inspection_id uuid, p_starts_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  is_admin boolean := private.has_role('admin');
  target public.inspections;
begin
  if exists (select 1 from private.user_blocks where user_blocks.user_id = caller) then
    raise exception using errcode = 'P0001', message = 'user_blocked';
  end if;
  target := private.lock_inspection(p_inspection_id);
  if caller is null or (target.requested_by <> caller and not is_admin) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  if target.status not in ('scheduled', 'inspector_assigned')
    or (target.starts_at <= now() and not is_admin) then
    raise exception using errcode = 'P0001', message = 'inspection_locked';
  end if;

  perform private.move_inspection(target, p_starts_at, '{}');
end;
$$;

create or replace function public.cancel_inspection(p_inspection_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  is_admin boolean := private.has_role('admin');
  reason text := private.trim_text(p_reason);
  target public.inspections;
begin
  target := private.lock_inspection(p_inspection_id);
  if caller is null or (target.requested_by <> caller and not is_admin) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  if not (
    (target.status in ('scheduled', 'inspector_assigned') and (target.starts_at > now() or is_admin))
    or (target.status = 'in_progress' and is_admin)
  ) then
    raise exception using errcode = 'P0001', message = 'inspection_locked';
  end if;
  if reason is null and (target.requested_by <> caller or target.status = 'in_progress') then
    raise exception using errcode = 'P0001', message = 'cancel_reason_required';
  end if;

  perform private.close_inspection(
    target,
    case
      when target.status = 'in_progress' then 'abandoned'
      when target.requested_by = caller then 'client_cancelled'
      else 'cancelled_by_admin'
    end::public.inspection_cancel_code,
    reason,
    jsonb_build_object('by_admin', target.requested_by <> caller)
  );
end;
$$;

create function public.resolve_missed_inspection(
  p_inspection_id uuid,
  p_code public.inspection_cancel_code,
  p_reason text default null,
  p_starts_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  reason text := private.trim_text(p_reason);
  target public.inspections;
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  target := private.lock_inspection(p_inspection_id);
  if target.status not in ('scheduled', 'inspector_assigned') then
    raise exception using errcode = 'P0001', message = 'inspection_locked';
  end if;
  if target.starts_at > now() then
    raise exception using errcode = 'P0001', message = 'inspection_not_missed';
  end if;
  if not coalesce(private.is_missed_visit_code(p_code, p_starts_at is null), false) then
    raise exception using errcode = 'P0001', message = 'missed_code_invalid';
  end if;
  if p_code = 'other' and reason is null then
    raise exception using errcode = 'P0001', message = 'cancel_reason_required';
  end if;
  if char_length(reason) > 300 then
    raise exception using errcode = 'P0001', message = 'cancel_reason_too_long';
  end if;

  if p_starts_at is null then
    perform private.close_inspection(target, p_code, reason, '{"by_admin": true}');
  else
    perform private.move_inspection(
      target, p_starts_at, jsonb_strip_nulls(jsonb_build_object('code', p_code, 'note', reason))
    );
  end if;
end;
$$;

comment on function public.resolve_missed_inspection(uuid, public.inspection_cancel_code, text, timestamptz) is 'An admin closes a visit that did not take place: moved to p_starts_at, or cancelled without it. The client can read the reason of a cancellation; for a move it stays in the event.';

create function public.refuse_inspection_consent(p_inspection_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  note text := private.trim_text(p_note);
  target public.inspections;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if not private.is_inspection_startable(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_startable';
  end if;
  if char_length(note) > 300 then
    raise exception using errcode = 'P0001', message = 'cancel_reason_too_long';
  end if;
  if exists (
    select 1 from storage.objects
    where objects.bucket_id = 'inspection-media'
      and objects.name like p_inspection_id::text || '/signature/%'
  ) then
    raise exception using errcode = 'P0001', message = 'signature_not_removed';
  end if;

  perform private.close_inspection(
    target, 'consent_refused', null, jsonb_strip_nulls(jsonb_build_object('note', note))
  );
end;
$$;

comment on function public.refuse_inspection_consent(uuid, text) is 'The assigned inspector closes the visit when the owner refuses the agreement, in the same window as the start. A signature file uploaded before must be deleted through the Storage API first. The note is only for admins.';

create function private.is_inspection_startable(p_inspection public.inspections)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_inspection.status = 'inspector_assigned'
    and now() >= p_inspection.starts_at - interval '60 minutes'
    and (now() at time zone 'Europe/Bucharest')::date = (p_inspection.starts_at at time zone 'Europe/Bucharest')::date;
$$;

revoke execute on function private.is_inspection_startable(public.inspections) from public, anon, authenticated;

create or replace function public.start_inspection(
  p_inspection_id uuid,
  p_signer_name text,
  p_language text,
  p_signature_path text,
  p_accepted_section_ids uuid[],
  p_latitude double precision default null,
  p_longitude double precision default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  form_id uuid;
  consent_id uuid;
begin
  target := private.lock_assigned_inspection(p_inspection_id);

  if not private.is_inspection_startable(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_startable';
  end if;

  select id into form_id from public.inspection_form_versions where status = 'published';
  select id into consent_id from public.consent_versions where status = 'published';
  if form_id is null or consent_id is null then
    raise exception using errcode = 'P0001', message = 'form_not_published';
  end if;

  if coalesce(p_language, '') not in ('ro', 'en')
    or char_length(btrim(coalesce(p_signer_name, ''))) not between 1 and 120
    or (
      select coalesce(array_agg(id order by id), '{}') from public.consent_sections
      where consent_version_id = consent_id
    ) is distinct from (
      select coalesce(array_agg(distinct id order by id), '{}') from unnest(p_accepted_section_ids) as id
    ) then
    raise exception using errcode = 'P0001', message = 'consent_incomplete';
  end if;

  if p_signature_path is null
    or p_signature_path not like p_inspection_id::text || '/signature/%'
    or not exists (
      select 1 from storage.objects
      where objects.bucket_id = 'inspection-media' and objects.name = p_signature_path
    ) then
    raise exception using errcode = 'P0001', message = 'signature_missing';
  end if;

  insert into public.inspection_consents (
    inspection_id, consent_version_id, language, signer_name, signature_path, sections_snapshot,
    latitude, longitude, created_by
  )
  select
    p_inspection_id,
    consent_id,
    p_language,
    btrim(p_signer_name),
    p_signature_path,
    jsonb_agg(
      jsonb_build_object(
        'title', case when p_language = 'en' then sections.title_en else sections.title_ro end,
        'text', case when p_language = 'en' then sections.text_en else sections.text_ro end,
        'check', case when p_language = 'en' then sections.check_en else sections.check_ro end,
        'accepted', true
      )
      order by sections.position
    ),
    p_latitude,
    p_longitude,
    (select auth.uid())
  from public.consent_sections as sections
  where sections.consent_version_id = consent_id;

  update public.inspections
  set status = 'in_progress',
    form_version_id = form_id,
    consent_version_id = consent_id,
    started_at = now()
  where id = p_inspection_id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    p_inspection_id,
    'started',
    (select auth.uid()),
    jsonb_build_object('consent_version_id', consent_id, 'language', p_language)
  );
end;
$$;

create function public.admin_missed_inspections(p_city_id uuid default null)
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_id uuid,
  city_name text,
  client_name text,
  client_phone text,
  access_name text,
  access_phone text,
  inspector_id uuid,
  inspector_name text,
  former_inspector_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return query
  select
    inspections.id,
    inspections.number,
    inspections.status,
    inspections.starts_at,
    inspections.ends_at,
    properties.address_text,
    properties.city_id,
    cities.name,
    client.full_name,
    client.phone,
    inspections.access_name,
    inspections.access_phone,
    inspections.inspector_id,
    inspector.full_name,
    case when inspections.inspector_id is null then former.full_name end
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles as client on client.id = inspections.requested_by
  left join public.profiles as inspector on inspector.id = inspections.inspector_id
  left join public.profiles as former on former.id = private.assigned_inspector_of(inspections.id)
  where inspections.status in ('scheduled', 'inspector_assigned')
    and inspections.ends_at <= now()
    and (p_city_id is null or properties.city_id = p_city_id)
    and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
  order by inspections.starts_at, inspections.number;
end;
$$;

comment on function public.admin_missed_inspections(uuid) is 'Visits that were never started and whose end time has passed, with or without an inspector.';

create function public.admin_cancelled_inspections(
  p_city_id uuid default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  number integer,
  starts_at timestamptz,
  ends_at timestamptz,
  started_at timestamptz,
  address_text text,
  city_id uuid,
  city_name text,
  client_name text,
  inspector_name text,
  cancel_code public.inspection_cancel_code,
  cancel_reason text,
  cancelled_by_name text,
  cancelled_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return query
  select
    inspections.id,
    inspections.number,
    inspections.starts_at,
    inspections.ends_at,
    inspections.started_at,
    properties.address_text,
    properties.city_id,
    cities.name,
    client.full_name,
    inspector.full_name,
    inspections.cancel_code,
    coalesce(
      inspections.cancel_reason,
      (
        select events.details ->> 'note' from public.inspection_events as events
        where events.inspection_id = inspections.id and events.kind = 'cancelled'
        order by events.created_at desc
        limit 1
      )
    ),
    canceller.full_name,
    inspections.cancelled_at,
    count(*) over ()
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles as client on client.id = inspections.requested_by
  left join public.profiles as inspector on inspector.id = private.assigned_inspector_of(inspections.id)
  left join public.profiles as canceller on canceller.id = inspections.cancelled_by
  where inspections.status = 'cancelled'
    and (p_city_id is null or properties.city_id = p_city_id)
    and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
  order by inspections.cancelled_at desc, inspections.number desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

comment on function public.admin_cancelled_inspections(uuid, integer, integer) is 'Read only: every cancelled visit with its reason, author, date and the inspector it had then.';

revoke execute on function public.resolve_missed_inspection(uuid, public.inspection_cancel_code, text, timestamptz) from public, anon;
revoke execute on function public.refuse_inspection_consent(uuid, text) from public, anon;
revoke execute on function public.admin_missed_inspections(uuid) from public, anon;
revoke execute on function public.admin_cancelled_inspections(uuid, integer, integer) from public, anon;
grant execute on function public.resolve_missed_inspection(uuid, public.inspection_cancel_code, text, timestamptz) to authenticated;
grant execute on function public.refuse_inspection_consent(uuid, text) to authenticated;
grant execute on function public.admin_missed_inspections(uuid) to authenticated;
grant execute on function public.admin_cancelled_inspections(uuid, integer, integer) to authenticated;
