alter table public.online_reports add column request_id uuid;

comment on column public.online_reports.request_id is 'Chosen by the browser for one order and sent again with every attempt of that order, so a double click or a retry after a lost answer gives the same report. A new order has a new one. Null for orders placed without it.';

create unique index online_reports_owner_request_idx on public.online_reports (owner_id, request_id) where request_id is not null;

create function private.requested_online_report(p_request_id uuid)
returns uuid
language sql
volatile
security definer
set search_path = ''
as $$
  select online_reports.id
  from public.online_reports
  where online_reports.owner_id = (select auth.uid())
    and online_reports.request_id = p_request_id;
$$;

comment on function private.requested_online_report(uuid) is 'The report the caller already ordered with this request, if any. Volatile, so that after waiting for a simultaneous attempt it sees the report that attempt created.';

revoke execute on function private.requested_online_report(uuid) from public, anon, authenticated;

drop function public.create_online_report(text, double precision, double precision, text, smallint, numeric, smallint, smallint, boolean, smallint);
drop function public.create_listing_online_report(uuid, timestamptz, text, smallint, numeric, smallint, smallint, boolean, smallint);

create function public.create_online_report(
  p_address_text text,
  p_latitude double precision,
  p_longitude double precision,
  p_locale text default null,
  p_declared_rooms smallint default null,
  p_declared_area_m2 numeric default null,
  p_declared_floor smallint default null,
  p_declared_building_floors smallint default null,
  p_declared_has_elevator boolean default null,
  p_declared_construction_year smallint default null,
  p_request_id uuid default null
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

  report_id := private.requested_online_report(p_request_id);
  if report_id is not null then
    return report_id;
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
    declared_has_elevator, declared_construction_year, request_id
  )
  values (
    caller, report_city_id, report_location, clean_address, report_locale, 'queued',
    p_declared_rooms, p_declared_area_m2, p_declared_floor, p_declared_building_floors,
    p_declared_has_elevator, p_declared_construction_year, p_request_id
  )
  on conflict (owner_id, request_id) where request_id is not null do nothing
  returning id into report_id;

  if report_id is null then
    return private.requested_online_report(p_request_id);
  end if;

  perform pg_notify('online_report_queued', report_id::text);

  return report_id;
end;
$$;

comment on function public.create_online_report(text, double precision, double precision, text, smallint, numeric, smallint, smallint, boolean, smallint, uuid) is 'Orders a Smart Check report and queues it. Sending the same p_request_id again returns the report already ordered.';

revoke execute on function public.create_online_report(text, double precision, double precision, text, smallint, numeric, smallint, smallint, boolean, smallint, uuid) from public, anon;
grant execute on function public.create_online_report(text, double precision, double precision, text, smallint, numeric, smallint, smallint, boolean, smallint, uuid) to authenticated;

create function public.create_listing_online_report(
  p_listing_id uuid,
  p_listing_updated_at timestamptz,
  p_locale text,
  p_declared_rooms smallint default null,
  p_declared_area_m2 numeric default null,
  p_declared_floor smallint default null,
  p_declared_building_floors smallint default null,
  p_declared_has_elevator boolean default null,
  p_declared_construction_year smallint default null,
  p_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  item public.listings;
  report_id uuid := private.requested_online_report(p_request_id);
begin
  if report_id is not null then
    return report_id;
  end if;

  perform 1 from public.listings where id = p_listing_id and owner_id = auth.uid() for update;
  if not found then
    raise exception using errcode = '42501', message = 'listing_unavailable';
  end if;

  item := private.owned_smart_check_listing(p_listing_id);
  if item.updated_at is distinct from p_listing_updated_at then
    raise exception using errcode = 'P0001', message = 'listing_changed';
  end if;

  return public.create_online_report(
    item.street_label || ', ' || item.city, item.latitude, item.longitude, p_locale,
    p_declared_rooms, p_declared_area_m2, p_declared_floor, p_declared_building_floors,
    p_declared_has_elevator, p_declared_construction_year, p_request_id
  );
end;
$$;

comment on function public.create_listing_online_report(uuid, timestamptz, text, smallint, numeric, smallint, smallint, boolean, smallint, uuid) is 'Orders a Smart Check report for a listing of the caller, with the address and pin of the listing. Sending the same p_request_id again returns the report already ordered, even if the listing changed meanwhile.';

revoke execute on function public.create_listing_online_report(uuid, timestamptz, text, smallint, numeric, smallint, smallint, boolean, smallint, uuid) from public, anon;
grant execute on function public.create_listing_online_report(uuid, timestamptz, text, smallint, numeric, smallint, smallint, boolean, smallint, uuid) to authenticated;
