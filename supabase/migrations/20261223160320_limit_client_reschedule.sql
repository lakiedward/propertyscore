alter table public.inspections add column client_moved_at timestamptz;

comment on column public.inspections.client_moved_at is 'When the client used their single move. A move made by an admin leaves it unchanged. Not readable by authenticated: clients receive the result through my_inspections.';

create function private.client_reschedule_notice()
returns interval
language sql
immutable
set search_path = ''
as $$
  select interval '24 hours';
$$;

create function private.client_reschedule_block(p_inspection public.inspections)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_inspection.status not in ('scheduled', 'inspector_assigned') or p_inspection.starts_at <= now() then 'inspection_locked'
    when p_inspection.client_moved_at is not null then 'reschedule_already_used'
    when p_inspection.starts_at - now() < private.client_reschedule_notice() then 'reschedule_too_late'
  end;
$$;

comment on function private.client_reschedule_block(public.inspections) is 'Why the client cannot move the visit, as an error code, or null when they can. A client moves a visit once, at least 24 real hours before it starts.';

revoke execute on function private.client_reschedule_notice() from public, anon, authenticated;
revoke execute on function private.client_reschedule_block(public.inspections) from public, anon, authenticated;

drop function public.reschedule_inspection(uuid, timestamptz);

create function public.reschedule_inspection(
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
  end if;

  perform private.move_inspection(target, p_starts_at, jsonb_build_object('by_admin', moves_as_admin));

  if not moves_as_admin then
    update public.inspections set client_moved_at = now() where inspections.id = target.id;
  end if;
end;
$$;

comment on function public.reschedule_inspection(uuid, timestamptz, boolean) is 'The client moves a visit once, at least 24 hours before it. An admin moves any visit that was not started, at any hour. An admin who moves their own booking follows the rule of the client unless p_as_admin is true, as sent by the admin screens; the flag means nothing for anybody else.';

revoke execute on function public.reschedule_inspection(uuid, timestamptz, boolean) from public, anon;
grant execute on function public.reschedule_inspection(uuid, timestamptz, boolean) to authenticated;

drop function public.my_inspections();

create function public.my_inspections()
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_name text,
  city_id uuid,
  property_type public.listing_property_type,
  area_m2 numeric,
  floor smallint,
  building_floors smallint,
  access_mode public.inspection_access_mode,
  access_name text,
  access_phone text,
  access_tags text[],
  access_notes text,
  inspector_name text,
  price numeric,
  currency text,
  payment_status public.inspection_payment_status,
  assigned_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz,
  can_reschedule boolean,
  can_cancel boolean,
  reschedule_until timestamptz,
  reschedule_blocked_by text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    inspections.id,
    inspections.number,
    inspections.status,
    inspections.starts_at,
    inspections.ends_at,
    properties.address_text,
    cities.name,
    properties.city_id,
    properties.property_type,
    properties.area_m2,
    properties.floor,
    properties.building_floors,
    inspections.access_mode,
    inspections.access_name,
    inspections.access_phone,
    inspections.access_tags,
    inspections.access_notes,
    inspector.full_name,
    inspections.price,
    inspections.currency,
    inspections.payment_status,
    inspections.assigned_at,
    inspections.cancelled_at,
    inspections.created_at,
    block.reason is null,
    inspections.status in ('scheduled', 'inspector_assigned') and inspections.starts_at > now(),
    case when block.reason is null then inspections.starts_at - private.client_reschedule_notice() end,
    block.reason
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles as inspector on inspector.id = inspections.inspector_id
  cross join lateral (select private.client_reschedule_block(inspections) as reason) as block
  where inspections.requested_by = (select auth.uid())
  order by inspections.starts_at desc;
$$;

comment on function public.my_inspections() is 'The visits of the caller. reschedule_until is the last moment for the single move; reschedule_blocked_by is the error code reschedule_inspection would answer.';

revoke execute on function public.my_inspections() from public, anon;
grant execute on function public.my_inspections() to authenticated;
