create function private.online_coverage_at(p_lat double precision, p_lng double precision)
returns table (covered boolean, city_slug text, reason text)
language plpgsql
stable
set search_path = ''
as $$
declare
  report_location extensions.geography;
  report_city_id uuid;
  report_city_slug text;
  ready_snapshot_id uuid;
begin
  if p_lat is null or p_lng is null
    or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    return query select false, null::text, 'location_invalid'::text;
    return;
  end if;

  report_location := extensions.st_point(p_lng, p_lat, 4326)::extensions.geography;

  select c.id, c.slug into report_city_id, report_city_slug
  from public.cities c
  where c.has_online_coverage and extensions.st_intersects(c.boundary, report_location)
  order by c.position
  limit 1;

  if report_city_id is null then
    return query select false, null::text, 'outside_coverage'::text;
    return;
  end if;

  ready_snapshot_id := private.current_score_snapshot_id();
  if ready_snapshot_id is null then
    return query select false, null::text, 'no_ready_snapshot'::text;
    return;
  end if;

  perform 1
  from public.score_snapshots s
  join public.scoring_versions v on v.id = s.scoring_version_id
  join private.grid_cells g
    on g.size_m = (v.params ->> 'cell_size_m')::integer
    and g.city_id = report_city_id
    and extensions.st_intersects(g.geometry, report_location)
  join private.cell_scores cs on cs.snapshot_id = s.id and cs.cell_id = g.id
  where s.id = ready_snapshot_id;

  if not found then
    return query select false, null::text, 'outside_coverage'::text;
    return;
  end if;

  return query select true, report_city_slug, null::text;
end;
$$;

revoke all on function private.online_coverage_at(double precision, double precision)
from public, anon, authenticated;

create function public.check_online_coverage(p_lat double precision, p_lng double precision)
returns table (covered boolean, city_slug text, reason text)
language sql
stable
security definer
set search_path = ''
as $$
  select coverage.covered, coverage.city_slug, coverage.reason
  from private.online_coverage_at(p_lat, p_lng) coverage;
$$;

revoke all on function public.check_online_coverage(double precision, double precision)
from public, anon, authenticated;
grant execute on function public.check_online_coverage(double precision, double precision)
to anon, authenticated;

create or replace function public.create_online_report(
  p_address_text text,
  p_latitude double precision,
  p_longitude double precision,
  p_locale text default null,
  p_declared_rooms smallint default null,
  p_declared_area_m2 numeric default null,
  p_declared_floor smallint default null,
  p_declared_building_floors smallint default null,
  p_declared_has_elevator boolean default null,
  p_declared_construction_year smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  clean_address text := btrim(p_address_text);
  report_location extensions.geography;
  report_city_id uuid;
  coverage_error text;
  report_locale text;
  report_id uuid;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;

  if clean_address is null or char_length(clean_address) not between 3 and 300 then
    raise exception using errcode = 'P0001', message = 'address_invalid';
  end if;

  select coverage.reason, c.id into coverage_error, report_city_id
  from private.online_coverage_at(p_latitude, p_longitude) coverage
  left join public.cities c on c.slug = coverage.city_slug;

  if coverage_error is not null then
    raise exception using errcode = 'P0001', message = coverage_error;
  end if;

  report_location := extensions.st_point(p_longitude, p_latitude, 4326)::extensions.geography;

  if not exists (
    select 1 from public.smartcheck_unlimited_accounts a where a.user_id = caller
  ) then
    raise exception using errcode = 'P0001', message = 'payment_required';
  end if;

  select coalesce(p_locale, p.locale, 'ro') into report_locale
  from (select 1) as one
  left join public.profiles p on p.id = caller;

  insert into public.online_reports (
    owner_id, city_id, location, address_text, locale, status,
    declared_rooms, declared_area_m2, declared_floor, declared_building_floors,
    declared_has_elevator, declared_construction_year
  )
  values (
    caller, report_city_id, report_location, clean_address, report_locale, 'queued',
    p_declared_rooms, p_declared_area_m2, p_declared_floor, p_declared_building_floors,
    p_declared_has_elevator, p_declared_construction_year
  )
  returning id into report_id;

  perform pg_notify('online_report_queued', report_id::text);

  return report_id;
end;
$$;
