alter policy "Inspectors can read their profile and admins can read every inspector"
  on public.inspector_profiles
  using (
    (select auth.uid()) = user_id
    or (
      coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(user_id) = (select private.is_test_account(auth.uid()))
    )
  );

alter policy "Inspectors can read their weekly hours and admins can read every inspector's"
  on public.inspector_weekly_hours
  using (
    (select auth.uid()) = inspector_id
    or (
      coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(inspector_id) = (select private.is_test_account(auth.uid()))
    )
  );

alter policy "Inspectors can read their exceptions and admins can read every inspector's"
  on public.inspector_exceptions
  using (
    (select auth.uid()) = inspector_id
    or (
      coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(inspector_id) = (select private.is_test_account(auth.uid()))
    )
  );

alter policy "Owners can read their properties and admins can read every property"
  on public.properties
  using (
    (select auth.uid()) = owner_id
    or (
      coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(owner_id) = (select private.is_test_account(auth.uid()))
    )
  );

alter policy "Clients read their inspections, inspectors their assigned ones and admins every one"
  on public.inspections
  using (
    (select auth.uid()) = requested_by
    or (
      (select auth.uid()) = inspector_id
      and coalesce(((select auth.jwt()) -> 'user_roles') ? 'inspector', false)
    )
    or (
      coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(requested_by) = (select private.is_test_account(auth.uid()))
    )
  );

alter policy "Assigned inspectors and admins read the signed consent" on public.inspection_consents
  using (
    exists (
      select 1 from public.inspections
      where inspections.id = inspection_consents.inspection_id
        and (
          coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
          or inspections.inspector_id = (select auth.uid())
        )
    )
  );

alter policy "Assigned inspectors and admins read the answers" on public.inspection_answers
  using (
    exists (
      select 1 from public.inspections
      where inspections.id = inspection_answers.inspection_id
        and (
          coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
          or inspections.inspector_id = (select auth.uid())
        )
    )
  );

alter policy "Assigned inspectors and admins read the media" on public.inspection_media
  using (
    exists (
      select 1 from public.inspections
      where inspections.id = inspection_media.inspection_id
        and (
          coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
          or inspections.inspector_id = (select auth.uid())
        )
    )
  );

alter policy "Owners can read decisions on their listings and admins can read every decision"
  on public.listing_decisions
  using (
    exists (
      select 1 from public.listings
      where listings.id = listing_decisions.listing_id
        and (
          listings.owner_id = (select auth.uid())
          or (
            coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
            and private.is_test_account(listings.owner_id) = (select private.is_test_account(auth.uid()))
          )
        )
    )
  );

alter policy "Assigned inspectors and admins read inspection files" on storage.objects
  using (
    bucket_id = 'inspection-media'
    and exists (
      select 1 from public.inspections
      where inspections.id::text = (storage.foldername(name))[1]
        and (
          coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
          or inspections.inspector_id = (select auth.uid())
        )
    )
  );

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
  select events.kind, actor.full_name, events.details, events.created_at
  from public.inspection_events as events
  join public.inspections on inspections.id = events.inspection_id
  left join public.profiles as actor on actor.id = events.actor_id
  where events.inspection_id = p_inspection_id
    and (
      inspections.requested_by = (select auth.uid())
      or (
        private.has_role('admin')
        and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
      )
    )
  order by events.created_at;
$$;

-- Usage statistics omit QA. The existing deletion guards still check every reference.
create or replace function public.consent_version_usage()
returns table (consent_version_id uuid, inspection_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select versions.id, (
    select count(*)::integer
    from (
      select inspections.id from public.inspections where inspections.consent_version_id = versions.id
      union
      select inspection_consents.inspection_id
      from public.inspection_consents where inspection_consents.consent_version_id = versions.id
    ) as used
    join public.inspections on inspections.id = used.id
    where not private.is_test_account(inspections.requested_by)
  )
  from public.consent_versions as versions
  where versions.status <> 'draft';
end;
$$;

create or replace function public.inspection_form_version_usage()
returns table (form_version_id uuid, inspection_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select versions.id, (
    select count(*)::integer from public.inspections
    where inspections.form_version_id = versions.id
      and not private.is_test_account(inspections.requested_by)
  )
  from public.inspection_form_versions as versions
  where versions.status <> 'draft';
end;
$$;

create or replace function public.admin_unassigned_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return (
    select count(*)::integer
    from public.inspections
    join public.properties on properties.id = inspections.property_id
    join public.cities on cities.id = properties.city_id
    where inspections.status = 'scheduled'
      and not private.is_test_account(inspections.requested_by)
      and inspections.ends_at > now()
  );
end;
$$;

create or replace function public.admin_inspections(
  p_from timestamptz,
  p_to timestamptz,
  p_city_id uuid default null,
  p_unassigned_only boolean default false
)
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_id uuid,
  city_name text,
  property_type public.listing_property_type,
  area_m2 numeric,
  floor smallint,
  building_floors smallint,
  client_name text,
  client_phone text,
  access_mode public.inspection_access_mode,
  access_name text,
  access_phone text,
  access_tags text[],
  access_notes text,
  inspector_id uuid,
  inspector_name text,
  price numeric,
  currency text,
  payment_status public.inspection_payment_status,
  created_at timestamptz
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
  if p_unassigned_only then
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
      properties.property_type,
      properties.area_m2,
      properties.floor,
      properties.building_floors,
      client.full_name,
      client.phone,
      inspections.access_mode,
      inspections.access_name,
      inspections.access_phone,
      inspections.access_tags,
      inspections.access_notes,
      inspections.inspector_id,
      inspector.full_name,
      inspections.price,
      inspections.currency,
      inspections.payment_status,
      inspections.created_at
    from public.inspections
    join public.properties on properties.id = inspections.property_id
    join public.cities on cities.id = properties.city_id
    left join public.profiles as client on client.id = inspections.requested_by
    left join public.profiles as inspector on inspector.id = inspections.inspector_id
    where (p_city_id is null or properties.city_id = p_city_id)
      and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
      and inspections.status = 'scheduled'
      and inspections.ends_at > now()
    order by inspections.starts_at, inspections.number;
  elsif not p_unassigned_only then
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
      properties.property_type,
      properties.area_m2,
      properties.floor,
      properties.building_floors,
      client.full_name,
      client.phone,
      inspections.access_mode,
      inspections.access_name,
      inspections.access_phone,
      inspections.access_tags,
      inspections.access_notes,
      inspections.inspector_id,
      inspector.full_name,
      inspections.price,
      inspections.currency,
      inspections.payment_status,
      inspections.created_at
    from public.inspections
    join public.properties on properties.id = inspections.property_id
    join public.cities on cities.id = properties.city_id
    left join public.profiles as client on client.id = inspections.requested_by
    left join public.profiles as inspector on inspector.id = inspections.inspector_id
    where (p_city_id is null or properties.city_id = p_city_id)
      and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
      and inspections.status <> 'cancelled'
      and inspections.starts_at < p_to
      and inspections.ends_at > p_from
    order by inspections.starts_at, inspections.number;
  end if;
end;
$$;

create or replace function public.admin_inspectors(p_city_id uuid default null)
returns table (
  user_id uuid,
  full_name text,
  phone text,
  city_id uuid,
  city_name text,
  is_active boolean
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
    profiles.user_id,
    people.full_name,
    people.phone,
    profiles.city_id,
    cities.name,
    profiles.is_active
  from public.inspector_profiles as profiles
  join public.cities on cities.id = profiles.city_id
  left join public.profiles as people on people.id = profiles.user_id
  where (p_city_id is null or profiles.city_id = p_city_id)
    and private.is_test_account(profiles.user_id) = (select private.is_test_account(auth.uid()))
    and exists (
      select 1 from public.user_roles
      where user_roles.user_id = profiles.user_id and user_roles.role = 'inspector'
    )
  order by cities.name, people.full_name;
end;
$$;

create or replace function private.city_slot_counts(
  p_city_id uuid,
  p_starts timestamptz[],
  p_exclude_inspection_id uuid
)
returns table (starts_at timestamptz, working integer, free integer)
language sql
stable
security definer
set search_path = ''
as $$
  with scope as (
    select coalesce(
      (
        select private.is_test_account(inspections.requested_by)
        from public.inspections where inspections.id = p_exclude_inspection_id
      ),
      private.is_test_account((select auth.uid()))
    ) as is_test
  ), starts as (
    select
      requested.slot,
      requested.starts_at,
      requested.starts_at at time zone 'Europe/Bucharest' as local_start,
      (requested.starts_at + interval '2 hours') at time zone 'Europe/Bucharest' as local_end
    from unnest(p_starts) with ordinality as requested (starts_at, slot)
  ),
  inspectors as (
    select profiles.user_id
    from public.inspector_profiles as profiles
    where profiles.city_id = p_city_id
      and profiles.is_active
      and private.is_test_account(profiles.user_id) = (select is_test from scope)
      and exists (
        select 1 from public.user_roles
        where user_roles.user_id = profiles.user_id and user_roles.role = 'inspector'
      )
  ),
  working as (
    select
      starts.slot,
      starts.local_start::date = starts.local_end::date
      and not exists (
        select 1
        from public.inspector_exceptions as exception
        where exception.inspector_id = inspectors.user_id
          and exception.starts_at < starts.starts_at + interval '2 hours'
          and exception.ends_at > starts.starts_at
      )
      and not exists (
        select 1
        from public.inspections as booked
        where booked.inspector_id = inspectors.user_id
          and booked.status in ('inspector_assigned', 'in_progress', 'completed', 'book_ready')
          and booked.id is distinct from p_exclude_inspection_id
          and booked.starts_at < (starts.starts_at + interval '2 hours') + interval '30 minutes'
          and booked.ends_at > starts.starts_at - interval '30 minutes'
      ) as is_free
    from starts
    cross join inspectors
    where exists (
      select 1
      from public.inspector_weekly_hours as hours
      where hours.inspector_id = inspectors.user_id
        and hours.weekday = extract(isodow from starts.local_start)
        and hours.starts_at <= starts.local_start::time
        and hours.ends_at >= starts.local_end::time
    )
  )
  select
    starts.starts_at,
    (select count(*)::integer from working where working.slot = starts.slot),
    greatest(
      (select count(*)::integer from working where working.slot = starts.slot and working.is_free)
      - (
        select count(*)::integer
        from public.inspections as booked
        join public.properties on properties.id = booked.property_id
        where properties.city_id = p_city_id
          and booked.status = 'scheduled'
          and private.is_test_account(booked.requested_by) = (select is_test from scope)
          and booked.id is distinct from p_exclude_inspection_id
          and booked.starts_at < starts.starts_at + interval '2 hours 30 minutes'
          and booked.ends_at > starts.starts_at - interval '30 minutes'
      ),
      0
    )
  from starts
  order by starts.slot;
$$;

create or replace function public.inspection_cities()
returns table (
  id uuid,
  slug text,
  name text,
  latitude double precision,
  longitude double precision,
  has_inspectors boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    cities.id,
    cities.slug,
    cities.name,
    extensions.st_y(cities.center::extensions.geometry),
    extensions.st_x(cities.center::extensions.geometry),
    exists (
      select 1
      from public.inspector_profiles as profiles
      where profiles.city_id = cities.id
        and profiles.is_active
        and private.is_test_account(profiles.user_id) = (select private.is_test_account(auth.uid()))
        and exists (
          select 1 from public.user_roles
          where user_roles.user_id = profiles.user_id and user_roles.role = 'inspector'
        )
    )
  from public.cities
  order by cities.position, cities.name;
$$;

create or replace function public.book_inspection(
  p_address_text text,
  p_city_id uuid,
  p_latitude double precision,
  p_longitude double precision,
  p_property_type public.listing_property_type,
  p_area_m2 numeric,
  p_starts_at timestamptz,
  p_access_mode public.inspection_access_mode,
  p_access_tags text[],
  p_payment_method public.inspection_payment_method,
  p_property_id uuid default null,
  p_listing_id uuid default null,
  p_year_built smallint default null,
  p_floor smallint default null,
  p_building_floors smallint default null,
  p_access_name text default null,
  p_access_phone text default null,
  p_access_notes text default null
)
returns table (id uuid, number integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  covered boolean;
  inside boolean;
  slot record;
  property_row_id uuid := p_property_id;
  saved public.properties;
  opener_name text;
  opener_phone text;
  created public.inspections;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;

  if exists (select 1 from private.user_blocks where user_blocks.user_id = caller) then
    raise exception using errcode = 'P0001', message = 'user_blocked';
  end if;

  if p_property_id is not null and not exists (
    select 1 from public.properties
    where properties.id = p_property_id and properties.owner_id = caller
  ) then
    raise exception using errcode = 'P0001', message = 'property_invalid';
  end if;

  if p_listing_id is not null and not exists (
    select 1 from public.listings
    where listings.id = p_listing_id and listings.owner_id = caller
  ) then
    raise exception using errcode = 'P0001', message = 'property_invalid';
  end if;

  select exists (
    select 1 from public.inspector_profiles as profiles
    where profiles.city_id = p_city_id
      and profiles.is_active
      and private.is_test_account(profiles.user_id) = private.is_test_account(caller)
      and exists (
        select 1 from public.user_roles
        where user_roles.user_id = profiles.user_id and user_roles.role = 'inspector'
      )
  ) into covered;

  select extensions.st_covers(
    cities.boundary,
    extensions.st_point(p_longitude, p_latitude, 4326)::extensions.geography
  )
  into inside
  from public.cities
  where cities.id = p_city_id;

  if not coalesce(covered, false) or not coalesce(inside, false) then
    raise exception using errcode = 'P0001', message = 'outside_coverage';
  end if;

  if not private.is_bookable_start(p_starts_at) then
    raise exception using errcode = 'P0001', message = 'slot_taken';
  end if;

  if p_access_mode = 'self' then
    select profiles.full_name, profiles.phone
    into opener_name, opener_phone
    from public.profiles
    where profiles.id = caller;
  else
    opener_name := nullif(btrim(p_access_name), '');
    opener_phone := private.normalize_phone(p_access_phone);
  end if;

  if opener_name is null or opener_phone is null
    or not coalesce(p_access_tags, '{}') <@ array['intercom', 'parking', 'pet', 'key_at_doorman']::text[]
    or char_length(coalesce(p_access_notes, '')) > 500 then
    raise exception using errcode = 'P0001', message = 'invalid_access';
  end if;

  perform private.lock_city_schedule(p_city_id);

  select * into slot from private.inspection_slot_counts(p_city_id, p_starts_at, null);
  if slot.free < 1 then
    raise exception using errcode = 'P0001', message = 'slot_taken';
  end if;

  begin
    if property_row_id is null then
      insert into public.properties (
        owner_id, listing_id, address_text, city_id, latitude, longitude, property_type,
        area_m2, year_built, floor, building_floors
      )
      values (
        caller, p_listing_id, btrim(p_address_text), p_city_id, p_latitude, p_longitude,
        p_property_type, p_area_m2, p_year_built, p_floor, p_building_floors
      )
      returning properties.id into property_row_id;
    else
      select * into saved from public.properties where properties.id = property_row_id;
      if not (
        saved.address_text is not distinct from btrim(p_address_text)
        and saved.city_id is not distinct from p_city_id
        and saved.latitude is not distinct from p_latitude
        and saved.longitude is not distinct from p_longitude
        and saved.property_type is not distinct from p_property_type
        and saved.area_m2 is not distinct from p_area_m2
        and saved.year_built is not distinct from p_year_built
        and saved.floor is not distinct from p_floor
        and saved.building_floors is not distinct from p_building_floors
      ) then
        insert into public.properties (
          owner_id, listing_id, address_text, city_id, latitude, longitude, property_type,
          area_m2, year_built, floor, building_floors
        )
        values (
          caller, saved.listing_id, btrim(p_address_text), p_city_id, p_latitude, p_longitude,
          p_property_type, p_area_m2, p_year_built, p_floor, p_building_floors
        )
        returning properties.id into property_row_id;
      end if;
    end if;
  exception
    when check_violation or not_null_violation then
      raise exception using errcode = 'P0001', message = 'property_invalid';
  end;

  insert into public.inspections (
    property_id, requested_by, starts_at, ends_at, access_mode, access_name, access_phone,
    access_tags, access_notes, payment_method
  )
  values (
    property_row_id, caller, p_starts_at, p_starts_at + interval '2 hours', p_access_mode,
    opener_name, opener_phone, coalesce(p_access_tags, '{}'), nullif(btrim(p_access_notes), ''),
    p_payment_method
  )
  returning * into created;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (created.id, 'booked', caller, jsonb_build_object('starts_at', created.starts_at));

  return query select created.id, created.number;
end;
$$;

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

create or replace function public.inspection_progress(p_inspection_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  select * into target from public.inspections where id = p_inspection_id;
  if target.id is null
    or not (
      (target.inspector_id = (select auth.uid()) and private.has_role('inspector'))
      or (
        private.has_role('admin')
        and private.is_test_account(target.requested_by) = (select private.is_test_account(auth.uid()))
      )
    ) then
    raise exception using errcode = 'P0001', message = 'inspection_not_found';
  end if;

  return jsonb_build_object(
    'answered', coalesce((select sum(answered) from private.inspection_category_scores(p_inspection_id)), 0),
    'total', coalesce((select sum(total) from private.inspection_category_scores(p_inspection_id)), 0),
    'photos', (select count(*) from public.inspection_media where inspection_id = p_inspection_id and kind = 'photo'),
    'videos', (select count(*) from public.inspection_media where inspection_id = p_inspection_id and kind = 'video'),
    'missing_media', coalesce(private.inspection_missing_media(p_inspection_id), 0),
    'score', private.inspection_total_score(p_inspection_id),
    'categories', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'category_id', scores.category_id,
            'answered', scores.answered,
            'total', scores.total,
            'score', round(scores.score, 1)
          )
        )
        from private.inspection_category_scores(p_inspection_id) as scores
      ),
      '[]'::jsonb
    )
  );
end;
$$;
