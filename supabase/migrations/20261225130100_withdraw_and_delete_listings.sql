create function private.apply_listing_revision(p_original_id uuid, p_revision_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.listings as original
  set
    transaction = revision.transaction,
    title = revision.title,
    street_label = revision.street_label,
    city = revision.city,
    rooms = revision.rooms,
    area_m2 = revision.area_m2,
    price = revision.price,
    currency = revision.currency,
    latitude = revision.latitude,
    longitude = revision.longitude,
    description = revision.description,
    floor = revision.floor,
    building_floors = revision.building_floors,
    year_built = revision.year_built,
    property_type = revision.property_type,
    bathrooms = revision.bathrooms,
    partitioning = revision.partitioning,
    comfort = revision.comfort,
    building_type = revision.building_type,
    house_type = revision.house_type,
    land_area_m2 = revision.land_area_m2,
    has_basement = revision.has_basement,
    has_semibasement = revision.has_semibasement,
    has_attic = revision.has_attic,
    interior_condition = revision.interior_condition,
    heating = revision.heating,
    cooling = revision.cooling,
    furnishing = revision.furnishing,
    pets = revision.pets,
    is_passive_house = revision.is_passive_house,
    balconies = revision.balconies,
    parking_spaces = revision.parking_spaces,
    utilities = revision.utilities,
    building_services = revision.building_services,
    has_elevator = revision.has_elevator,
    has_shared_yard = revision.has_shared_yard,
    pool = revision.pool,
    yard = revision.yard
  from public.listings as revision
  where original.id = p_original_id and revision.id = p_revision_id;

  delete from public.listing_photos where listing_id = p_original_id;
  update public.listing_photos set listing_id = p_original_id where listing_id = p_revision_id;
end;
$$;

revoke all on function private.apply_listing_revision(uuid, uuid) from public, anon, authenticated;

create or replace function public.decide_listing(
  p_listing_id uuid,
  p_decision public.listing_decision,
  p_reasons public.listing_decision_reason[],
  p_message text
)
returns public.listing_decisions
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  current_status public.listing_status;
  listing_owner uuid;
  original_id uuid;
  clean_reasons public.listing_decision_reason[];
  clean_message text := nullif(btrim(p_message), '');
  decision_row public.listing_decisions;
begin
  if caller is null or not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;

  select revision_of into original_id
  from public.listings
  where id = p_listing_id;

  if original_id is not null then
    perform 1 from public.listings where id = original_id for update;
  end if;

  select status, revision_of, owner_id into current_status, original_id, listing_owner
  from public.listings
  where id = p_listing_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'listing_not_found';
  end if;

  perform private.require_same_account_scope(listing_owner);

  if current_status <> 'pending_approval' and not (
    current_status = 'approved' and p_decision = 'rejected' and original_id is null
  ) then
    raise exception using errcode = 'P0001', message = 'listing_not_pending';
  end if;

  select coalesce(array_agg(distinct reason order by reason), '{}')
  into clean_reasons
  from unnest(coalesce(p_reasons, '{}')) as reason;

  if p_decision = 'approved' and cardinality(clean_reasons) > 0
    or p_decision = 'rejected' and (
      cardinality(clean_reasons) = 0
      or not clean_reasons <@ array['photos', 'personal_data', 'price_area', 'description', 'contact_details']::public.listing_decision_reason[]
    )
    or p_decision = 'blocked' and (
      cardinality(clean_reasons) = 0
      or not clean_reasons <@ array['duplicate', 'unavailable', 'personal_data', 'rules']::public.listing_decision_reason[]
    ) then
    raise exception using errcode = 'P0001', message = 'decision_reason_invalid';
  end if;

  if p_decision <> 'approved' and clean_message is null then
    raise exception using errcode = 'P0001', message = 'decision_message_required';
  end if;

  if char_length(clean_message) > 2000 then
    raise exception using errcode = 'P0001', message = 'decision_message_too_long';
  end if;

  if original_id is not null and p_decision <> 'rejected' then
    update public.listing_decisions set listing_id = original_id where listing_id = p_listing_id;

    insert into public.listing_decisions (listing_id, decision, reasons, message, decided_by)
    values (original_id, p_decision, clean_reasons, clean_message, caller)
    returning * into decision_row;

    if p_decision = 'approved' then
      perform private.apply_listing_revision(original_id, p_listing_id);
      update public.listings set decided_at = decision_row.created_at where id = original_id;
    else
      update public.listings
      set status = 'blocked', decided_at = decision_row.created_at
      where id = original_id;
    end if;

    delete from public.listings where id = p_listing_id;
    return decision_row;
  end if;

  if current_status = 'approved' then
    update public.listing_decisions
    set listing_id = p_listing_id
    where listing_id in (select listings.id from public.listings where listings.revision_of = p_listing_id);

    delete from public.listings where revision_of = p_listing_id;
  end if;

  insert into public.listing_decisions (listing_id, decision, reasons, message, decided_by)
  values (p_listing_id, p_decision, clean_reasons, clean_message, caller)
  returning * into decision_row;

  update public.listings
  set
    status = p_decision::text::public.listing_status,
    decided_at = decision_row.created_at,
    published_at = case when p_decision = 'approved' then decision_row.created_at else published_at end
  where id = p_listing_id;

  return decision_row;
end;
$$;

create or replace function private.guard_listing_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_account_switch boolean := coalesce(current_setting('app.account_block_switch', true), '') = 'on';
  is_withdrawal boolean := coalesce(current_setting('app.listing_withdrawal', true), '') = 'on';
begin
  if new.status is distinct from old.status and not (
    (old.status in ('draft', 'rejected') and new.status = 'pending_approval')
    or (old.status = 'pending_approval' and new.status in ('approved', 'rejected', 'blocked'))
    or (old.status = 'approved' and new.status in ('rejected', 'blocked') and old.revision_of is null)
    or (is_account_switch and old.status = 'approved' and new.status = 'suspended')
    or (is_account_switch and old.status = 'suspended' and new.status = 'approved')
    or (is_withdrawal and old.status = 'approved' and new.status = 'draft' and old.revision_of is null)
  ) then
    raise exception using errcode = 'P0001', message = 'listing_invalid_transition';
  end if;
  return new;
end;
$$;

create function public.withdraw_listing(p_listing_id uuid)
returns public.listing_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  current_status public.listing_status;
  open_revision uuid;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'not_signed_in';
  end if;

  select status into current_status
  from public.listings
  where id = p_listing_id and owner_id = caller and revision_of is null
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'listing_not_found';
  end if;
  if current_status <> 'approved' then
    return current_status;
  end if;

  select id into open_revision from public.listings where revision_of = p_listing_id for update;
  if found then
    update public.listing_decisions set listing_id = p_listing_id where listing_id = open_revision;
    perform private.apply_listing_revision(p_listing_id, open_revision);
    delete from public.listings where id = open_revision;
  end if;

  perform set_config('app.listing_withdrawal', 'on', true);
  update public.listings set status = 'draft', published_at = null where id = p_listing_id;
  perform set_config('app.listing_withdrawal', 'off', true);

  return 'draft'::public.listing_status;
end;
$$;

comment on function public.withdraw_listing(uuid) is 'Takes an approved listing off the site at its owner''s request and leaves it as a draft with the latest changes of the owner, sent or not. Returns the status after the call; a listing that is not public stays as it is.';

create function public.delete_listing(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  current_status public.listing_status;
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'not_signed_in';
  end if;

  select status into current_status
  from public.listings
  where id = p_listing_id and owner_id = caller and revision_of is null
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'listing_not_found';
  end if;
  if current_status not in ('draft', 'rejected') then
    raise exception using errcode = 'P0001', message = 'listing_invalid_transition';
  end if;

  delete from public.listings where id = p_listing_id;
end;
$$;

comment on function public.delete_listing(uuid) is 'Deletes for good a draft or rejected listing of the caller; the worker then deletes its photo files.';

revoke execute on function public.withdraw_listing(uuid), public.delete_listing(uuid) from public, anon;
grant execute on function public.withdraw_listing(uuid), public.delete_listing(uuid) to authenticated;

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
    case when listings.status = 'approved' then listings.title end,
    case when listings.status = 'approved' then listings.photo_path end,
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

drop trigger favorite_listings_snapshot_listing on public.favorite_listings;
drop function private.snapshot_favorite_listing();
alter table public.favorite_listings drop column saved_title, drop column saved_photo_path;
