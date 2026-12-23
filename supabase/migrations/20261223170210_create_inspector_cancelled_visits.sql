create or replace function private.assigned_inspector_of(p_inspection_id uuid)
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
        else coalesce(events.details ->> 'inspector_id', events.details ->> 'previous_inspector_id')::uuid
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

create function private.is_late_cancellation(p_inspection public.inspections)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_inspection.status = 'cancelled'
    and p_inspection.started_at is null
    and p_inspection.cancel_code is distinct from 'consent_refused'
    and (
      p_inspection.starts_at - p_inspection.cancelled_at < interval '24 hours'
      or (p_inspection.cancelled_at at time zone 'Europe/Bucharest')::date
        = (p_inspection.starts_at at time zone 'Europe/Bucharest')::date
    )
    and (now() at time zone 'Europe/Bucharest')::date <= (p_inspection.starts_at at time zone 'Europe/Bucharest')::date;
$$;

comment on function private.is_late_cancellation(public.inspections) is 'A visit cancelled on its day or less than 24 hours before, until that day ends in Romania. A visit the inspector closed or started is left out.';

revoke execute on function private.is_late_cancellation(public.inspections) from public, anon, authenticated;

create function public.inspector_cancelled_visits()
returns table (
  id uuid,
  number integer,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_name text,
  is_cancelled_by_client boolean,
  cancelled_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    inspections.id,
    inspections.number,
    inspections.starts_at,
    inspections.ends_at,
    properties.address_text,
    cities.name,
    inspections.cancel_code is not distinct from 'client_cancelled',
    inspections.cancelled_at
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  where private.has_role('inspector')
    and private.is_active_inspector((select auth.uid()))
    and inspections.status = 'cancelled'
    and inspections.starts_at > now() - interval '25 hours'
    and private.is_late_cancellation(inspections)
    and private.assigned_inspector_of(inspections.id) = (select auth.uid())
  order by inspections.starts_at;
$$;

comment on function public.inspector_cancelled_visits() is 'The visits of the caller that were cancelled late, so the inspector does not travel to them. No phone, no access notes; they disappear when the day of the visit ends.';

create function public.inspector_visit_outcome(p_inspection_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when inspections.inspector_id = (select auth.uid()) and inspections.status <> 'cancelled' then 'assigned'
    when inspections.status = 'cancelled' and private.assigned_inspector_of(inspections.id) = (select auth.uid()) then
      case inspections.cancel_code
        when 'client_cancelled' then 'cancelled_by_client'
        when 'consent_refused' then 'consent_refused'
        else 'closed_by_office'
      end
    else 'no_longer_assigned'
  end
  from public.inspections
  where inspections.id = p_inspection_id
    and private.has_role('inspector')
    and private.is_active_inspector((select auth.uid()))
    and (
      inspections.inspector_id = (select auth.uid())
      or exists (
        select 1 from public.inspection_events as events
        where events.inspection_id = inspections.id
          and (select auth.uid())::text in (events.details ->> 'inspector_id', events.details ->> 'previous_inspector_id')
      )
    );
$$;

comment on function public.inspector_visit_outcome(uuid) is 'What happened to a visit the caller has or had: assigned, cancelled_by_client, consent_refused, closed_by_office or no_longer_assigned. Null for a visit that was never theirs.';

revoke execute on function public.inspector_cancelled_visits() from public, anon;
revoke execute on function public.inspector_visit_outcome(uuid) from public, anon;
grant execute on function public.inspector_cancelled_visits() to authenticated;
grant execute on function public.inspector_visit_outcome(uuid) to authenticated;

create or replace function public.reschedule_inspection(
  p_inspection_id uuid,
  p_starts_at timestamptz,
  p_as_admin boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  is_admin boolean := private.has_role('admin');
  moves_as_admin boolean;
  block text;
  target public.inspections;
begin
  if exists (select 1 from private.user_blocks where user_blocks.user_id = caller) then
    raise exception using errcode = 'P0001', message = 'user_blocked';
  end if;
  target := private.lock_inspection(p_inspection_id);
  if caller is null or (target.requested_by <> caller and not is_admin) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  moves_as_admin := is_admin and (target.requested_by <> caller or coalesce(p_as_admin, false));

  if moves_as_admin then
    if target.status not in ('scheduled', 'inspector_assigned') then
      raise exception using errcode = 'P0001', message = 'inspection_locked';
    end if;
  else
    block := private.client_reschedule_block(target);
    if block is not null then
      raise exception using errcode = 'P0001', message = block;
    end if;
    if p_starts_at = target.starts_at then
      raise exception using errcode = 'P0001', message = 'slot_taken';
    end if;
  end if;

  perform private.move_inspection(target, p_starts_at, jsonb_build_object('by_admin', moves_as_admin));

  if not moves_as_admin then
    update public.inspections set client_moved_at = now() where inspections.id = target.id;
  end if;
end;
$$;

drop function public.admin_cancelled_inspections(uuid, integer, integer);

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
  client_phone text,
  inspector_name text,
  inspector_phone text,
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
    case when inspections.cancel_code = 'consent_refused' then client.phone end,
    inspector.full_name,
    case when private.is_late_cancellation(inspections) then inspector.phone end,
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

comment on function public.admin_cancelled_inspections(uuid, integer, integer) is 'Read only: every cancelled visit with its reason, author, date and the inspector it had then. The phone of the client comes only after a refused agreement, the phone of the inspector only for a late cancellation, because those are the calls an admin has to make.';

revoke execute on function public.admin_cancelled_inspections(uuid, integer, integer) from public, anon;
grant execute on function public.admin_cancelled_inspections(uuid, integer, integer) to authenticated;
