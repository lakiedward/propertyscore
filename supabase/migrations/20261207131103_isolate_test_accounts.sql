create table private.test_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table private.test_accounts enable row level security;
revoke all on private.test_accounts from public, anon, authenticated, service_role;

comment on table private.test_accounts is
  'Accounts used for QA. Change membership with private.set_test_account so listing map totals stay current.';

create function private.is_test_account(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.test_accounts where user_id = p_user_id);
$$;

revoke all on function private.is_test_account(uuid) from public, anon, authenticated, service_role;
-- RLS policies resolve this function by OID. API roles still have no USAGE on private.
grant execute on function private.is_test_account(uuid) to anon, authenticated;

-- Remember which approved listings were omitted from the cached public map.
-- The owner marker can be gone by the time account deletion cascades to listings.
create table private.listing_map_test_exclusions (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table private.listing_map_test_exclusions enable row level security;
revoke all on private.listing_map_test_exclusions from public, anon, authenticated, service_role;

create function private.set_test_account(p_user_id uuid, p_is_test boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  listing public.listings;
begin
  if p_is_test is null then
    raise exception using errcode = '22004', message = 'test_account_flag_required';
  end if;

  perform 1 from auth.users where id = p_user_id for no key update;
  if not found then
    raise exception using errcode = 'P0001', message = 'user_not_found';
  end if;

  -- Serialize marking with listing approval, updates and account deletion.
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

revoke all on function private.set_test_account(uuid, boolean) from public, anon, authenticated, service_role;

alter policy "Visitors can read approved listings" on public.listings
  using (status = 'approved' and not private.is_test_account(owner_id));

alter policy "Signed-in users can read approved listings, their own and, as admins, every submitted listing"
  on public.listings
  using (
    (status = 'approved' and not private.is_test_account(owner_id))
    or (select auth.uid()) = owner_id
    or (
      status <> 'draft'
      and coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(owner_id) = (select private.is_test_account(auth.uid()))
    )
  );

alter policy "Users can read their own profile and admins can read every profile" on public.profiles
  using (
    (select auth.uid()) = id
    or (
      coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(id) = (select private.is_test_account(auth.uid()))
    )
  );

alter policy "Signed-in users can read photos of approved listings, their own and, as admins, every photo"
  on public.listing_photos
  using (
    (select auth.uid()) = owner_id
    or (
      coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(owner_id) = (select private.is_test_account(auth.uid()))
    )
    or exists (
      select 1 from public.listings
      where listings.id = listing_photos.listing_id and listings.status = 'approved'
        and not private.is_test_account(listings.owner_id)
    )
  );

create or replace function private.sync_listing_map_counts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  was_counted boolean := false;
  will_be_excluded boolean := false;
  will_be_counted boolean := false;
begin
  if tg_op <> 'INSERT' then
    was_counted := old.status = 'approved' and not exists (
      select 1 from private.listing_map_test_exclusions where listing_id = old.id
    );
  end if;
  if tg_op <> 'DELETE' then
    will_be_excluded := new.status = 'approved' and private.is_test_account(new.owner_id);
    will_be_counted := new.status = 'approved' and not will_be_excluded;
  end if;

  if tg_op = 'UPDATE' and was_counted and will_be_counted
    and new.transaction = old.transaction
    and new.price_band = old.price_band
    and new.county_id = old.county_id
    and new.latitude = old.latitude
    and new.longitude = old.longitude then
    return null;
  end if;

  if was_counted then
    perform private.change_listing_map_counts(old.transaction, old.price_band, old.county_id, old.location_3857, -1);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if will_be_counted then
    perform private.change_listing_map_counts(new.transaction, new.price_band, new.county_id, new.location_3857, 1);
  end if;

  if will_be_excluded then
    insert into private.listing_map_test_exclusions (listing_id) values (new.id) on conflict do nothing;
  elsif tg_op = 'UPDATE' then
    delete from private.listing_map_test_exclusions where listing_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger listings_sync_map_counts on public.listings;

create trigger listings_sync_map_counts
  after insert or update of status, transaction, latitude, longitude, price, currency, price_band, county_id, owner_id
  on public.listings
  for each row execute function private.sync_listing_map_counts();

-- The exclusion still exists before the FK cascade removes it.
create trigger listings_remove_map_counts
  before delete on public.listings
  for each row execute function private.sync_listing_map_counts();

create function private.can_see_listing_in_favorites(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.listings
    where id = p_listing_id
      and owner_id is distinct from (select auth.uid())
      and private.is_test_account(owner_id)
  );
$$;

revoke all on function private.can_see_listing_in_favorites(uuid) from public, anon, authenticated, service_role;
grant execute on function private.can_see_listing_in_favorites(uuid) to authenticated;

alter policy "Users can read their favourite listings" on public.favorite_listings
  using (
    (select auth.uid()) = owner_id
    and private.can_see_listing_in_favorites(listing_id)
  );

alter policy "Users can read their own roles and admins can read every role" on public.user_roles
  using (
    (select auth.uid()) = user_id
    or (
      coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
      and private.is_test_account(user_id) = (select private.is_test_account(auth.uid()))
    )
  );

create or replace function private.rebuild_listing_map()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  truncate private.listing_map_cells, private.listing_map_counts;

  insert into private.listing_map_cells (transaction, price_band, zoom, cx, cy, listing_count, sum_x, sum_y)
  select
    listings.transaction,
    listings.price_band,
    keys.zoom,
    keys.cx,
    keys.cy,
    count(*),
    sum(extensions.st_x(listings.location_3857)),
    sum(extensions.st_y(listings.location_3857))
  from public.listings
  cross join lateral private.listing_map_cell_keys(listings.location_3857) as keys
  where listings.status = 'approved'
    and not private.is_test_account(listings.owner_id)
  group by 1, 2, 3, 4, 5;

  insert into private.listing_map_counts (transaction, price_band, county_id, listing_count)
  select listings.transaction, listings.price_band, listings.county_id, count(*)
  from public.listings
  where listings.status = 'approved'
    and not private.is_test_account(listings.owner_id)
  group by 1, 2, 3;
end;
$$;

create or replace function private.listing_map_tile_groups(
  p_z integer,
  p_x integer,
  p_y integer,
  p_transaction public.listing_transaction,
  p_bands smallint[]
)
returns table (cx integer, cy integer, listing_count integer, center_x double precision, center_y double precision)
language plpgsql
stable
set search_path = ''
as $$
declare
  origin constant double precision := 20037508.342789244;
  ring constant integer := 8;
  cell_size double precision := 2 * origin / (8 * power(2, p_z));
  envelope extensions.geometry := extensions.st_tileenvelope(p_z, p_x, p_y);
  groups private.listing_map_group[];
begin
  if p_z <= 13 then
    select array_agg(row(cells.cx, cells.cy, cells.listing_count, cells.sum_x, cells.sum_y)::private.listing_map_group)
    into groups
    from (
      select
        cells.cx,
        cells.cy,
        sum(cells.listing_count)::integer as listing_count,
        sum(cells.sum_x) as sum_x,
        sum(cells.sum_y) as sum_y
      from private.listing_map_cells cells
      where cells.transaction = p_transaction
        and cells.price_band = any (p_bands)
        and cells.zoom = p_z
        and cells.cx between p_x * 8 - ring and p_x * 8 + 7 + ring
        and cells.cy between p_y * 8 - ring and p_y * 8 + 7 + ring
      group by cells.cx, cells.cy
    ) as cells;
  else
    select array_agg(row(members.cx, members.cy, members.listing_count, members.sum_x, members.sum_y)::private.listing_map_group)
    into groups
    from (
      select
        floor((extensions.st_x(listings.location_3857) + origin) / cell_size)::integer as cx,
        floor((origin - extensions.st_y(listings.location_3857)) / cell_size)::integer as cy,
        count(*)::integer as listing_count,
        sum(extensions.st_x(listings.location_3857)) as sum_x,
        sum(extensions.st_y(listings.location_3857)) as sum_y
      from public.listings
      where listings.status = 'approved'
        and not private.is_test_account(listings.owner_id)
        and listings.transaction = p_transaction
        and listings.price_band = any (p_bands)
        and listings.location_3857 operator(extensions.&&) extensions.st_expand(envelope, ring * cell_size)
      group by 1, 2
    ) as members;
  end if;

  return query
  select grouped.cx, grouped.cy, grouped.listing_count, grouped.center_x, grouped.center_y
  from private.group_listing_map_cells(groups, cell_size) as grouped
  where floor((grouped.center_x + origin) / cell_size)::integer between p_x * 8 and p_x * 8 + 7
    and floor((origin - grouped.center_y) / cell_size)::integer between p_y * 8 and p_y * 8 + 7;
end;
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
          extensions.st_asmvtgeom(singles.location_3857, envelope) as geom
        from singles
      ) as pin
    ), ''::bytea)
  into tile;

  return tile;
end;
$$;

create or replace function public.list_my_favorite_listings(
  p_limit integer,
  p_before_saved_at timestamptz default null,
  p_before_listing_id uuid default null
)
returns table (
  listing_id uuid,
  saved_at timestamptz,
  is_available boolean,
  title text,
  photo_path text,
  transaction public.listing_transaction,
  price numeric,
  currency text,
  rooms smallint,
  area_m2 numeric,
  city text,
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    listings.id,
    favorite_listings.created_at,
    listings.status = 'approved',
    case
      when listings.status = 'approved' then listings.title
      when listings.status = 'blocked' then null
      else nullif(favorite_listings.saved_title, '')
    end,
    case
      when listings.status = 'approved' then listings.photo_path
      when listings.status = 'blocked' then null
      else favorite_listings.saved_photo_path
    end,
    case when listings.status = 'approved' then listings.transaction end,
    case when listings.status = 'approved' then listings.price end,
    case when listings.status = 'approved' then listings.currency end,
    case when listings.status = 'approved' then listings.rooms end,
    case when listings.status = 'approved' then listings.area_m2 end,
    case when listings.status = 'approved' then listings.city end,
    (
      select count(*)
      from public.favorite_listings as saved
      where saved.owner_id = (select auth.uid())
        and private.can_see_listing_in_favorites(saved.listing_id)
    )
  from public.favorite_listings
  join public.listings on listings.id = favorite_listings.listing_id
  where favorite_listings.owner_id = (select auth.uid())
    and private.can_see_listing_in_favorites(favorite_listings.listing_id)
    and (
      p_before_saved_at is null
      or p_before_listing_id is null
      or (favorite_listings.created_at, favorite_listings.listing_id)
        < (p_before_saved_at, p_before_listing_id)
    )
  order by favorite_listings.created_at desc, favorite_listings.listing_id desc
  limit least(greatest(coalesce(p_limit, 24), 1), 100);
$$;

create or replace function public.listing_moderation_counts()
returns table (status public.listing_status, total integer)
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
  select statuses.status, (
    select count(*)::integer from public.listings
    where listings.status = statuses.status and not private.is_test_account(listings.owner_id)
  )
  from unnest(array['pending_approval', 'approved', 'rejected', 'blocked']::public.listing_status[])
    with ordinality as statuses (status, sort_order)
  order by statuses.sort_order;
end;
$$;

create or replace function public.admin_user_role_counts()
returns table (role public.app_role, amount bigint, total bigint)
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
  select roles.role, count(user_roles.id), (select count(*) from auth.users where not private.is_test_account(users.id))
  from unnest(enum_range(null::public.app_role)) as roles (role)
  left join public.user_roles on user_roles.role = roles.role
    and not private.is_test_account(user_roles.user_id)
  group by roles.role
  order by roles.role;
end;
$$;

create or replace function public.admin_list_users(
  p_search text,
  p_role public.app_role default null,
  p_blocked boolean default null,
  p_city_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  full_name text,
  email text,
  phone text,
  roles public.app_role[],
  inspector_city_id uuid,
  inspector_city_name text,
  is_blocked boolean,
  block_reason text,
  created_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  escaped text := replace(
    replace(replace(coalesce(btrim(p_search), ''), '\', '\\'), '%', '\%'),
    '_',
    '\_'
  );
  pattern text := '%' || lower(extensions.unaccent(escaped)) || '%';
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return query
  with people as (
    select
      users.id,
      profiles.full_name,
      users.email::text as email,
      profiles.phone,
      coalesce(
        (
          select array_agg(user_roles.role order by user_roles.role)
          from public.user_roles
          where user_roles.user_id = users.id
        ),
        '{}'
      ) as roles,
      inspector.city_id,
      inspector.is_active as is_active_inspector,
      cities.name as city_name,
      coalesce(users.banned_until > now(), false) as is_blocked,
      blocks.reason as block_reason,
      users.created_at
    from auth.users
    left join public.profiles on profiles.id = users.id
    left join public.inspector_profiles as inspector on inspector.user_id = users.id
    left join public.cities on cities.id = inspector.city_id
    left join private.user_blocks as blocks on blocks.user_id = users.id
    where private.is_test_account(users.id) = (select private.is_test_account(auth.uid()))
  )
  select
    people.id,
    people.full_name,
    people.email,
    people.phone,
    people.roles,
    people.city_id,
    people.city_name,
    people.is_blocked,
    people.block_reason,
    people.created_at,
    count(*) over ()
  from people
  where (p_role is null or p_role = any (people.roles))
    and (p_blocked is null or people.is_blocked = p_blocked)
    and (
      p_city_id is null
      or (
        people.city_id = p_city_id
        and people.is_active_inspector
        and 'inspector' = any (people.roles)
      )
    )
    and (
      coalesce(btrim(p_search), '') = ''
      or lower(extensions.unaccent(coalesce(people.full_name, ''))) like pattern escape '\'
      or lower(people.email) like pattern escape '\'
      or coalesce(people.phone, '') like '%' || escaped || '%' escape '\'
    )
  order by people.created_at desc, people.id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
