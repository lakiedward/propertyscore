create table private.listing_phone_choices (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  shown_at timestamptz not null default now(),
  hidden_at timestamptz,
  text_version text not null check (text_version ~ '^[a-z0-9.-]{1,40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table private.listing_phone_choices is 'Listings whose owner chose to show the phone of the account: when it was turned on and off, and the version of the text the owner agreed to. No row means never shown.';

create table private.held_listing_phones (
  owner_id uuid not null references auth.users (id) on delete cascade,
  phone text not null,
  held_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (owner_id, phone)
);

create index held_listing_phones_held_by_idx on private.held_listing_phones (held_by);

comment on table private.held_listing_phones is 'Numbers an admin stopped after somebody said the number is theirs. The account cannot show that number in any listing until an admin releases it.';

create table private.listing_phone_views (
  viewer_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (viewer_id, listing_id)
);

create index listing_phone_views_listing_idx on private.listing_phone_views (listing_id);
create index listing_phone_views_viewed_at_idx on private.listing_phone_views (viewed_at);

comment on table private.listing_phone_views is 'Who asked for the phone of which listing, only for the limit of 30 listings. Rows count for 23 hours and the worker deletes them every minute, so none is kept for more than 24 hours.';

alter table private.listing_phone_choices enable row level security;
alter table private.held_listing_phones enable row level security;
alter table private.listing_phone_views enable row level security;
revoke all on table private.listing_phone_choices, private.held_listing_phones, private.listing_phone_views
  from public, anon, authenticated;

create trigger listing_phone_choices_set_updated_at
  before update on private.listing_phone_choices
  for each row execute function private.set_updated_at();

create function private.listing_shown_phone(p_listing_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select profiles.phone
  from public.listings
  join private.listing_phone_choices as choices on choices.listing_id = listings.id
  join public.profiles on profiles.id = listings.owner_id
  where listings.id = p_listing_id
    and listings.revision_of is null
    and choices.hidden_at is null
    and not exists (
      select 1 from private.held_listing_phones as held
      where held.owner_id = listings.owner_id and held.phone = profiles.phone
    );
$$;

create function private.has_listing_phone(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_public_listing(p_listing_id) and private.listing_shown_phone(p_listing_id) is not null;
$$;

create type private.listing_phone_state as (is_shown boolean, is_held boolean);

create function private.listing_phone_state(p_listing_id uuid)
returns private.listing_phone_state
language sql
stable
security definer
set search_path = ''
as $$
  select row(
    exists (
      select 1 from private.listing_phone_choices as choices
      where choices.listing_id = coalesce(listings.revision_of, listings.id) and choices.hidden_at is null
    ),
    exists (
      select 1
      from private.held_listing_phones as held
      join public.profiles on profiles.id = held.owner_id and profiles.phone = held.phone
      where held.owner_id = listings.owner_id
    )
  )::private.listing_phone_state
  from public.listings
  where listings.id = p_listing_id
    and (
      listings.owner_id = (select auth.uid())
      or (
        listings.status <> 'draft'
        and private.has_role('admin')
        and private.is_test_account(listings.owner_id) = (select private.is_test_account(auth.uid()))
      )
    );
$$;

comment on function private.listing_phone_state(uuid) is 'Whether the owner turned the phone on for a listing and whether an admin stopped the current number. A revision has the choice of its original.';

revoke all on function private.listing_shown_phone(uuid) from public, anon, authenticated;
revoke all on function private.has_listing_phone(uuid) from public, anon, authenticated;
revoke all on function private.listing_phone_state(uuid) from public, anon, authenticated;
grant execute on function private.has_listing_phone(uuid) to anon, authenticated;
grant execute on function private.listing_phone_state(uuid) to authenticated;

create or replace view public.public_listings with (security_invoker = true) as
select
  id, status, transaction, title, public_street as street_label, city, rooms, area_m2, price, currency,
  public_latitude as latitude, public_longitude as longitude,
  private.listing_physical_verification(id) as verification, private.has_smart_check(id) as has_smart_check, photo_path, published_at, floor, building_floors, year_built, description,
  property_type, bathrooms, partitioning, comfort, building_type, house_type, land_area_m2,
  has_basement, has_semibasement, has_attic, interior_condition, heating, cooling, furnishing, pets,
  is_passive_house, balconies, parking_spaces, utilities, building_services, has_elevator,
  has_shared_yard, pool, yard,
  private.has_listing_phone(id) as has_phone
from public.listings
where status = 'approved' and private.is_public_listing(id);

create or replace view public.moderation_listings with (security_invoker = true) as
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
  location_3857,
  owner_id,
  parking_spaces,
  partitioning,
  pets,
  photo_path,
  pool,
  price,
  price_band,
  property_type,
  public_latitude,
  public_longitude,
  public_street,
  published_at,
  revision_of,
  rooms,
  status,
  submitted_at,
  title,
  transaction,
  updated_at,
  utilities,
  yard,
  year_built,
  (private.listing_exact_address(id)).street_label,
  (private.listing_exact_address(id)).latitude,
  (private.listing_exact_address(id)).longitude,
  private.listing_physical_verification(id) as verification,
  (private.listing_phone_state(id)).is_shown as phone_shown,
  (private.listing_phone_state(id)).is_held as phone_held
from public.listings
where status <> 'draft'
  and coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
  and private.is_test_account(owner_id) = (select private.is_test_account(auth.uid()));

create or replace view public.my_listings with (security_invoker = true) as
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
  location_3857,
  owner_id,
  parking_spaces,
  partitioning,
  pets,
  photo_path,
  pool,
  price,
  price_band,
  property_type,
  public_latitude,
  public_longitude,
  public_street,
  published_at,
  revision_of,
  rooms,
  status,
  submitted_at,
  title,
  transaction,
  updated_at,
  utilities,
  yard,
  year_built,
  (private.listing_exact_address(id)).street_label,
  (private.listing_exact_address(id)).latitude,
  (private.listing_exact_address(id)).longitude,
  (private.listing_phone_state(id)).is_shown as phone_shown,
  (private.listing_phone_state(id)).is_held as phone_held
from public.listings
where owner_id = (select auth.uid());

create function public.set_listing_phone_visibility(
  p_listing_id uuid,
  p_is_shown boolean,
  p_text_version text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  original_id uuid;
  caller_phone text;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'not_signed_in';
  end if;

  select coalesce(revision_of, id) into original_id
  from public.listings
  where id = p_listing_id and owner_id = caller;
  if found then
    perform 1 from public.listings where id = original_id and owner_id = caller for update;
  end if;
  if not found then
    raise exception using errcode = 'P0001', message = 'listing_not_found';
  end if;

  if not coalesce(p_is_shown, false) then
    update private.listing_phone_choices set hidden_at = now()
    where listing_id = original_id and hidden_at is null;
    return false;
  end if;

  if p_text_version is null or p_text_version !~ '^[a-z0-9.-]{1,40}$' then
    raise exception using errcode = 'P0001', message = 'listing_phone_text_version_invalid';
  end if;

  select phone into caller_phone from public.profiles where id = caller for share;
  if caller_phone is null then
    raise exception using errcode = 'P0001', message = 'listing_phone_missing';
  end if;
  if exists (
    select 1 from private.held_listing_phones where owner_id = caller and phone = caller_phone
  ) then
    raise exception using errcode = 'P0001', message = 'listing_phone_held';
  end if;

  insert into private.listing_phone_choices as choices (listing_id, text_version)
  values (original_id, p_text_version)
  on conflict (listing_id) do update
  set shown_at = now(), hidden_at = null, text_version = excluded.text_version
  where choices.hidden_at is not null;
  return true;
end;
$$;

comment on function public.set_listing_phone_visibility(uuid, boolean, text) is 'Turns the phone of the account on or off in one listing of the caller, at once and without a new review. Accepts a revision and changes its original. p_text_version names the text next to the choice and is needed to turn it on.';

create function public.get_listing_phone(p_listing_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  shown_phone text;
  is_owner boolean;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'not_signed_in';
  end if;
  if not private.is_public_listing(p_listing_id) then
    raise exception using errcode = 'P0001', message = 'listing_unavailable';
  end if;

  shown_phone := private.listing_shown_phone(p_listing_id);
  if shown_phone is null then
    raise exception using errcode = 'P0001', message = 'listing_phone_hidden';
  end if;

  select owner_id = caller into is_owner from public.listings where id = p_listing_id;
  if is_owner then
    return shown_phone;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('listing_phone_views:' || caller::text, 0));
  delete from private.listing_phone_views
  where viewer_id = caller and viewed_at <= now() - interval '23 hours';

  if not exists (
    select 1 from private.listing_phone_views where viewer_id = caller and listing_id = p_listing_id
  ) then
    if (select count(*) from private.listing_phone_views where viewer_id = caller) >= 30 then
      raise exception using errcode = 'P0001', message = 'listing_phone_limit';
    end if;
    insert into private.listing_phone_views (viewer_id, listing_id) values (caller, p_listing_id);
  end if;
  return shown_phone;
end;
$$;

comment on function public.get_listing_phone(uuid) is 'The phone of a public listing whose owner chose to show it, for signed-in users only and for at most 30 different listings in 23 hours. The owner''s own number does not count.';

create function private.purge_listing_phone_views()
returns integer
language sql
volatile
set search_path = ''
as $$
  with purged as (
    delete from private.listing_phone_views where viewed_at <= now() - interval '23 hours' returning 1
  )
  select count(*)::integer from purged;
$$;

revoke all on function private.purge_listing_phone_views() from public, anon, authenticated;

create function private.listing_owner_for_admin(p_listing_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  listing_owner uuid;
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  select owner_id into listing_owner
  from public.listings
  where id = p_listing_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'listing_not_found';
  end if;
  perform private.require_same_account_scope(listing_owner);
  return listing_owner;
end;
$$;

revoke all on function private.listing_owner_for_admin(uuid) from public, anon, authenticated;

create function public.hold_listing_phone(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  listing_owner uuid := private.listing_owner_for_admin(p_listing_id);
  owner_phone text;
begin
  select phone into owner_phone from public.profiles where id = listing_owner for update;
  if owner_phone is null then
    raise exception using errcode = 'P0001', message = 'listing_phone_missing';
  end if;

  insert into private.held_listing_phones (owner_id, phone, held_by)
  values (listing_owner, owner_phone, (select auth.uid()))
  on conflict (owner_id, phone) do nothing;

  update private.listing_phone_choices as choices
  set hidden_at = now()
  from public.listings
  where listings.id = choices.listing_id and listings.owner_id = listing_owner and choices.hidden_at is null;
end;
$$;

comment on function public.hold_listing_phone(uuid) is 'Stops the current number of the owner in all of their listings, which stay public. They cannot turn the same number on again until release_listing_phone.';

create function public.release_listing_phone(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  listing_owner uuid := private.listing_owner_for_admin(p_listing_id);
begin
  delete from private.held_listing_phones where owner_id = listing_owner;
end;
$$;

comment on function public.release_listing_phone(uuid) is 'Lets the owner show their numbers again. The phone stays off until the owner turns it on.';

revoke execute on function
  public.set_listing_phone_visibility(uuid, boolean, text),
  public.get_listing_phone(uuid),
  public.hold_listing_phone(uuid),
  public.release_listing_phone(uuid)
from public, anon;
grant execute on function
  public.set_listing_phone_visibility(uuid, boolean, text),
  public.get_listing_phone(uuid),
  public.hold_listing_phone(uuid),
  public.release_listing_phone(uuid)
to authenticated;
