create table private.listing_smart_checks (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  report_id uuid not null references public.online_reports(id) on delete cascade
);

create index listing_smart_checks_report_idx on private.listing_smart_checks(report_id);
alter table private.listing_smart_checks enable row level security;
revoke all on private.listing_smart_checks from public, anon, authenticated;

create function private.clear_listing_smart_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'listings' then
    delete from private.listing_smart_checks where listing_id in (new.id, new.revision_of);
  else
    delete from private.listing_smart_checks where report_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function private.clear_listing_smart_check() from public, anon, authenticated;

create trigger clear_listing_smart_check
after insert or update of owner_id, status, latitude, longitude, city, street_label, revision_of on public.listings
for each row execute function private.clear_listing_smart_check();

create trigger clear_report_listing_marker
after update of owner_id, status, location, city_id, address_text, result, overall_score, generated_at, version on public.online_reports
for each row execute function private.clear_listing_smart_check();

create function private.has_smart_check(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.listing_smart_checks link
    join public.listings l on l.id = link.listing_id
    join public.online_reports r on r.id = link.report_id
    where l.id = p_listing_id
      and private.is_public_listing(l.id)
      and l.revision_of is null
      and not exists (select 1 from public.listings rev where rev.revision_of = l.id)
      and r.owner_id = l.owner_id
      and r.status = 'ready'
      and r.overall_score is not null
      and r.generated_at is not null
      and r.result <> '{}'::jsonb
      and r.latitude = l.latitude and r.longitude = l.longitude
  );
$$;

revoke all on function private.has_smart_check(uuid) from public;
grant execute on function private.has_smart_check(uuid) to anon, authenticated;

create function public.set_listing_smart_check(
  p_listing_id uuid,
  p_report_id uuid,
  p_publish_existence boolean,
  p_listing_updated_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  listing_version timestamptz;
begin
  select updated_at into listing_version from public.listings
  where id = p_listing_id and owner_id = caller for update;
  if not found then
    raise exception using errcode = '42501', message = 'listing_unavailable';
  end if;

  if p_publish_existence is false then
    delete from private.listing_smart_checks where listing_id = p_listing_id;
    return;
  end if;

  perform 1 from public.online_reports where id = p_report_id and owner_id = caller for update;
  if not found or p_publish_existence is not true or listing_version is distinct from p_listing_updated_at then
    raise exception using errcode = '42501', message = 'confirmation_unavailable';
  end if;

  insert into private.listing_smart_checks(listing_id, report_id)
  values (p_listing_id, p_report_id)
  on conflict (listing_id) do update set report_id = excluded.report_id;

  if not private.has_smart_check(p_listing_id) then
    raise exception using errcode = '42501', message = 'confirmation_unavailable';
  end if;
end;
$$;

revoke all on function public.set_listing_smart_check(uuid, uuid, boolean, timestamptz) from public, anon;
grant execute on function public.set_listing_smart_check(uuid, uuid, boolean, timestamptz) to authenticated;

create function private.listing_physical_verification(p_listing_id uuid)
returns public.listing_verification
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (
    select 1
    from public.listings l
    where l.id = p_listing_id
      and l.verification = 'physical'
      and (
        (l.status = 'approved' and not private.is_test_account(l.owner_id))
        or (
          l.status <> 'draft'
          and coalesce((auth.jwt() -> 'user_roles') ? 'admin', false)
          and private.is_test_account(l.owner_id) = private.is_test_account(auth.uid())
        )
      )
  ) then 'physical'::public.listing_verification else 'none'::public.listing_verification end;
$$;

revoke all on function private.listing_physical_verification(uuid) from public;
grant execute on function private.listing_physical_verification(uuid) to anon, authenticated;

revoke select (verification, smartcheck_score) on public.listings from public, anon, authenticated;
revoke select on public.listings from public, anon, authenticated;
grant select (
  area_m2,
  balconies,
  bathrooms,
  building_floors,
  building_services,
  building_type,
  city,
  comfort,
  cooling,
  county_id,
  created_at,
  currency,
  description,
  floor,
  furnishing,
  has_attic,
  has_basement,
  has_elevator,
  has_semibasement,
  has_shared_yard,
  heating,
  house_type,
  id,
  interior_condition,
  is_passive_house,
  land_area_m2,
  latitude,
  location_3857,
  longitude,
  parking_spaces,
  partitioning,
  pets,
  photo_path,
  pool,
  price,
  price_band,
  property_type,
  published_at,
  revision_of,
  rooms,
  status,
  street_label,
  title,
  transaction,
  updated_at,
  utilities,
  yard,
  year_built
) on public.listings to anon, authenticated;
grant select (owner_id, submitted_at, decided_at) on public.listings to authenticated;

drop view public.public_listings;
drop view public.moderation_listings;

create view public.public_listings with (security_invoker = true) as
select
  id, status, transaction, title, street_label, city, rooms, area_m2, price, currency, latitude, longitude,
  private.listing_physical_verification(id) as verification, private.has_smart_check(id) as has_smart_check, photo_path, published_at, floor, building_floors, year_built, description,
  property_type, bathrooms, partitioning, comfort, building_type, house_type, land_area_m2,
  has_basement, has_semibasement, has_attic, interior_condition, heating, cooling, furnishing, pets,
  is_passive_house, balconies, parking_spaces, utilities, building_services, has_elevator,
  has_shared_yard, pool, yard
from public.listings
where status = 'approved' and private.is_public_listing(id);

revoke all on public.public_listings from public, anon, authenticated;
grant select on public.public_listings to anon, authenticated;

create function public.smartcheck_score(public.public_listings)
returns smallint
language sql
immutable
security invoker
set search_path = ''
as $$
  select null::smallint;
$$;

revoke all on function public.smartcheck_score(public.public_listings) from public;
grant execute on function public.smartcheck_score(public.public_listings) to anon, authenticated;

create view public.moderation_listings with (security_invoker = true) as
select
  area_m2,
  balconies,
  bathrooms,
  building_floors,
  building_services,
  building_type,
  city,
  comfort,
  cooling,
  county_id,
  created_at,
  currency,
  decided_at,
  description,
  floor,
  furnishing,
  has_attic,
  has_basement,
  has_elevator,
  has_semibasement,
  has_shared_yard,
  heating,
  house_type,
  id,
  interior_condition,
  is_passive_house,
  land_area_m2,
  latitude,
  location_3857,
  longitude,
  owner_id,
  parking_spaces,
  partitioning,
  pets,
  photo_path,
  pool,
  price,
  price_band,
  property_type,
  published_at,
  revision_of,
  rooms,
  status,
  street_label,
  submitted_at,
  title,
  transaction,
  updated_at,
  utilities,
  private.listing_physical_verification(id) as verification,
  yard,
  year_built
from public.listings
where status <> 'draft'
  and coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
  and private.is_test_account(owner_id) = (select private.is_test_account(auth.uid()));

revoke all on public.moderation_listings from public, anon, authenticated;
grant select on public.moderation_listings to authenticated;

create or replace function private.set_listing_map_cache_header()
returns void
language sql
stable
set search_path = ''
as $$
  select set_config('response.headers', '[{"Cache-Control": "no-store"}]', true);
$$;

create or replace function public.listing_map_tile(
  p_z integer,
  p_x integer,
  p_y integer,
  p_transaction public.listing_transaction,
  p_max_price_eur integer default null
)
returns public."application/vnd.mapbox-vector-tile"
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bands smallint[];
  envelope extensions.geometry;
  cell_size double precision;
  origin constant double precision := 20037508.342789244;
  tile bytea;
begin
  if p_z is null or p_x is null or p_y is null
    or p_z < 4 or p_z > 22
    or p_x < 0 or p_y < 0
    or p_x >= power(2, p_z) or p_y >= power(2, p_z) then
    raise exception using errcode = 'P0001', message = 'invalid_tile';
  end if;

  bands := private.listing_map_bands(p_transaction, p_max_price_eur);
  envelope := extensions.st_tileenvelope(p_z, p_x, p_y);
  cell_size := 2 * origin / (8 * power(2, p_z));

  perform private.set_listing_map_cache_header();

  if p_z >= 16 then
    select extensions.st_asmvt(pin, 'listings', 4096, 'geom')
    into tile
    from (
      select
        listings.id::text as id,
        listings.price::double precision as price,
        listings.currency,
        private.has_smart_check(listings.id) as has_smart_check,
        extensions.st_asmvtgeom(listings.location_3857, envelope) as geom
      from public.listings
      where listings.status = 'approved'
        and not private.is_test_account(listings.owner_id)
        and listings.transaction = p_transaction
        and listings.price_band = any (bands)
        and listings.location_3857 operator(extensions.&&) envelope
        and floor((extensions.st_x(listings.location_3857) + origin) / cell_size)::integer between p_x * 8 and p_x * 8 + 7
        and floor((origin - extensions.st_y(listings.location_3857)) / cell_size)::integer between p_y * 8 and p_y * 8 + 7
    ) as pin;
    return coalesce(tile, ''::bytea);
  end if;

  with merged as (
    select * from private.listing_map_tile_groups(p_z, p_x, p_y, p_transaction, bands)
  ),
  singles as (
    select single.id, single.price, single.currency, single.location_3857
    from merged
    cross join lateral (
      select listings.id, listings.price, listings.currency, listings.location_3857
      from public.listings
      where listings.status = 'approved'
        and not private.is_test_account(listings.owner_id)
        and listings.transaction = p_transaction
        and listings.price_band = any (bands)
        and listings.location_3857 operator(extensions.&&) extensions.st_makeenvelope(
          merged.cx * cell_size - origin,
          origin - (merged.cy + 1) * cell_size,
          (merged.cx + 1) * cell_size - origin,
          origin - merged.cy * cell_size,
          3857
        )
        and floor((extensions.st_x(listings.location_3857) + origin) / cell_size)::integer = merged.cx
        and floor((origin - extensions.st_y(listings.location_3857)) / cell_size)::integer = merged.cy
      limit 1
    ) as single
    where merged.listing_count = 1
  )
  select
    coalesce((
      select extensions.st_asmvt(bubble, 'clusters', 4096, 'geom')
      from (
        select
          merged.listing_count,
          extensions.st_asmvtgeom(
            extensions.st_setsrid(extensions.st_makepoint(merged.center_x, merged.center_y), 3857),
            envelope
          ) as geom
        from merged
        where merged.listing_count > 1
      ) as bubble
    ), ''::bytea)
    || coalesce((
      select extensions.st_asmvt(pin, 'listings', 4096, 'geom')
      from (
        select
          singles.id::text as id,
          singles.price::double precision as price,
          singles.currency,
          private.has_smart_check(singles.id) as has_smart_check,
          extensions.st_asmvtgeom(singles.location_3857, envelope) as geom
        from singles
      ) as pin
    ), ''::bytea)
  into tile;

  return tile;
end;
$$;
