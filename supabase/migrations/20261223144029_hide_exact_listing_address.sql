create function private.listing_public_street(p_street_label text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  kinds constant text := '(strada|str|stradela|bulevardul|bulevard|bdul|b-dul|blvd|bld|bd|calea|cal|aleea|al|intrarea|intr|splaiul|spl|piața|piaţa|piata|șoseaua|şoseaua|soseaua|șos|şos|sos|drumul|fundătura|fundatura|prelungirea|pasajul)(\.\s?|\s)';
  street text := btrim(regexp_replace(coalesce(p_street_label, ''), '\s+', ' ', 'g'));
  dated text;
begin
  dated := (regexp_match(
    street,
    '^(' || kinds || '\d{1,2} (ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie))(?![[:alnum:]])',
    'i'
  ))[1];
  if dated is not null then
    return coalesce(
      (regexp_match(
        street,
        '^(' || kinds || '(24 ianuarie 1859|9 mai (1877|1945)|23 august 1944|1 decembrie 1918|(1[6-9]|2[0-5]) decembrie 1989))(?![[:alnum:]])',
        'i'
      ))[1],
      dated
    );
  end if;

  street := regexp_replace(street, '([,;:/|()#]|\[| [-–—] ).*$', '');
  street := regexp_replace(
    street,
    '\s*\m(nr|nmr|num|no|numar|număr|numarul|numărul|bl|bloc|blocul|sc|scara|et|etaj|etajul|ap|apt|apartament|apartamentul|camera|corp|corpul|lot|lotul|parcela|casa|vila|tronson|tronsonul|imobil|imobilul|interfon|cod|km|tel|telefon)\M.*$',
    '',
    'i'
  );
  if street ~ '\d.*\m[[:alpha:]]{3,}' then
    return null;
  end if;
  street := regexp_replace(street, '\s*\S*\d.*$', '');
  street := regexp_replace(street, '(\s+([[:alpha:]]|[IVXLC]+)\.?)+$', '');
  street := btrim(street, ' .-');

  if char_length(street) > 60
    or street !~* ('^' || kinds || '[[:alpha:]][[:alpha:].''’-]*( [[:alpha:].''’-]+){0,5}$')
    or street !~* ('^' || kinds || '.*[[:alpha:]]{3,}')
    or street ~ '\s[ivxlc]{2,}$'
    or street ~* '\m(bis|ter|complex|complexul|ansamblu|ansamblul|turn|turnul|residence|rezidence|rezidential|rezidențial|in|în|spate|vis|fata|fața|faţa|deasupra|parter|parterul|mansarda|mansardă|demisol|unu|una|numaru|colt|colț|colţ|langa|lângă|vizavi|aproape|peste|intersectie|intersecție|intersecţie|spatele|cu|doi|doua|două|trei|patru|cinci|sase|șase|şase|sapte|șapte|şapte|opt|noua|nouă|zece|[[:alpha:]]+(sprezece|spe|șpe|şpe)|[[:alpha:]]+zeci|suta|sută|sute)\M' then
    return null;
  end if;
  return street;
end;
$$;

comment on function private.listing_public_street(text) is 'The street of a listing without its number, block, staircase or flat. A dated name keeps its date (Str. 1 Decembrie 1918). Anything that cannot be separated safely gives null, and only the area is shown.';

create function private.listing_public_point(p_listing_id uuid, p_latitude double precision, p_longitude double precision)
returns point
language sql
immutable
set search_path = ''
as $$
  with metres as (
    select 300.0::double precision as cell, 111320.0::double precision as per_degree
  ),
  latitudes as (
    select cell, per_degree, (floor(p_latitude * per_degree / cell) + 0.5) * cell / per_degree as centre_latitude
    from metres
  ),
  centres as (
    select
      cell,
      per_degree,
      centre_latitude,
      per_degree * greatest(cos(radians(centre_latitude)), 0.01) as per_degree_longitude
    from latitudes
  ),
  spread as (
    select
      2 * pi() * (('x' || substr(md5(p_listing_id::text), 1, 8))::bit(32)::bigint / 4294967296.0) as angle,
      80 * sqrt(('x' || substr(md5(p_listing_id::text), 9, 8))::bit(32)::bigint / 4294967296.0) as distance
  )
  select point(
    round((
      (floor(p_longitude * per_degree_longitude / cell) + 0.5) * cell / per_degree_longitude
      + spread.distance * cos(spread.angle) / per_degree_longitude
    )::numeric, 6)::double precision,
    round((centre_latitude + spread.distance * sin(spread.angle) / per_degree)::numeric, 6)::double precision
  )
  from centres, spread;
$$;

comment on function private.listing_public_point(uuid, double precision, double precision) is 'Centre (longitude, latitude) of the public area of a listing: the middle of a fixed 300 m grid cell, moved up to 80 m by the listing id so that neighbours do not overlap on the map. It depends on the cell, never on the place inside it, so neither the id nor many listings of the same home give the exact point. The exact point is always within 300 m of it.';

create function private.is_within_public_area(
  p_public_latitude double precision,
  p_public_longitude double precision,
  p_latitude double precision,
  p_longitude double precision
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select sqrt(
    power((p_latitude - p_public_latitude) * 111320, 2)
    + power((p_longitude - p_public_longitude) * 111320 * cos(radians(p_public_latitude)), 2)
  ) <= 300;
$$;

revoke execute on function private.listing_public_street(text) from public, anon, authenticated;
revoke execute on function private.listing_public_point(uuid, double precision, double precision) from public, anon, authenticated;
revoke execute on function private.is_within_public_area(double precision, double precision, double precision, double precision)
  from public, anon, authenticated;

alter table public.listings
  add column public_street text,
  add column public_latitude double precision,
  add column public_longitude double precision;

alter table public.listings disable trigger user;
update public.listings
set public_street = private.listing_public_street(street_label),
  public_latitude = (private.listing_public_point(id, latitude, longitude))[1],
  public_longitude = (private.listing_public_point(id, latitude, longitude))[0];
update public.listings set county_id = private.county_at(public_longitude, public_latitude);
alter table public.listings enable trigger user;

alter table public.listings
  alter column public_latitude set default 0,
  alter column public_latitude set not null,
  alter column public_longitude set default 0,
  alter column public_longitude set not null;

comment on column public.listings.street_label is 'The address as the owner wrote it, number included. Not readable by anon or authenticated: owners read it through my_listings, admins through moderation_listings.';
comment on column public.listings.latitude is 'The exact pin. Not readable by anon or authenticated, see street_label.';
comment on column public.listings.longitude is 'The exact pin. Not readable by anon or authenticated, see street_label.';
comment on column public.listings.public_street is 'Written by the database from street_label. Null means that only the area is shown.';
comment on column public.listings.public_latitude is 'Written by the database: centre of the public area, 300 m around it. Kept while the exact pin stays inside the area.';
comment on column public.listings.public_longitude is 'Written by the database, see public_latitude.';

create or replace function private.set_listing_map_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  area point;
begin
  new.price_band := private.listing_price_band(new.transaction, new.price, new.currency);
  new.public_street := private.listing_public_street(new.street_label);

  if tg_op = 'UPDATE' and private.is_within_public_area(
    old.public_latitude, old.public_longitude, new.latitude, new.longitude
  ) then
    new.public_latitude := old.public_latitude;
    new.public_longitude := old.public_longitude;
  else
    area := private.listing_public_point(new.id, new.latitude, new.longitude);
    new.public_latitude := area[1];
    new.public_longitude := area[0];
  end if;

  if tg_op = 'INSERT'
    or new.public_latitude is distinct from old.public_latitude
    or new.public_longitude is distinct from old.public_longitude
    or new.county_id is distinct from old.county_id then
    new.county_id := private.county_at(new.public_longitude, new.public_latitude);
  end if;
  return new;
end;
$$;

create type private.listing_address as (street_label text, latitude double precision, longitude double precision);

create function private.listing_exact_address(p_listing_id uuid)
returns private.listing_address
language sql
stable
security definer
set search_path = ''
as $$
  select row(listings.street_label, listings.latitude, listings.longitude)::private.listing_address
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

comment on function private.listing_exact_address(uuid) is 'The exact address for the owner of the listing and for an admin of the same account group, null for anyone else.';

revoke execute on function private.listing_exact_address(uuid) from public, anon;
grant execute on function private.listing_exact_address(uuid) to authenticated;

create or replace view public.public_listings with (security_invoker = true) as
select
  id, status, transaction, title, public_street as street_label, city, rooms, area_m2, price, currency,
  public_latitude as latitude, public_longitude as longitude,
  private.listing_physical_verification(id) as verification, private.has_smart_check(id) as has_smart_check, photo_path, published_at, floor, building_floors, year_built, description,
  property_type, bathrooms, partitioning, comfort, building_type, house_type, land_area_m2,
  has_basement, has_semibasement, has_attic, interior_condition, heating, cooling, furnishing, pets,
  is_passive_house, balconies, parking_spaces, utilities, building_services, has_elevator,
  has_shared_yard, pool, yard
from public.listings
where status = 'approved' and private.is_public_listing(id);

comment on column public.public_listings.street_label is 'The street without its number, or null when only the area can be shown.';
comment on column public.public_listings.latitude is 'Centre of the public area (300 m around it), never the exact pin.';
comment on column public.public_listings.longitude is 'Centre of the public area (300 m around it), never the exact pin.';

drop view public.moderation_listings;
drop index public.listings_public_map_idx;
alter table public.listings drop column location_3857;
alter table public.listings
  add column location_3857 extensions.geometry(Point, 3857) generated always as (
    extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(public_longitude, public_latitude), 4326), 3857)
  ) stored;
comment on column public.listings.location_3857 is 'The centre of the public area for the map tiles, never the exact pin.';
create index listings_map_location_idx on public.listings using gist (location_3857) where status = 'approved';
create index listings_public_map_idx on public.listings (transaction, public_latitude, public_longitude)
where status = 'approved';

revoke select (street_label, latitude, longitude) on public.listings from anon, authenticated;
grant select (public_street, public_latitude, public_longitude, location_3857) on public.listings to anon, authenticated;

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
  private.listing_physical_verification(id) as verification
from public.listings
where status <> 'draft'
  and coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
  and private.is_test_account(owner_id) = (select private.is_test_account(auth.uid()));

revoke all on public.moderation_listings from public, anon, authenticated;
grant select on public.moderation_listings to authenticated;

create view public.my_listings with (security_invoker = true) as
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
  (private.listing_exact_address(id)).longitude
from public.listings
where owner_id = (select auth.uid());

comment on view public.my_listings is 'The listings of the caller with their exact address. The public_ columns are what everybody else sees.';

revoke all on public.my_listings from public, anon, authenticated;
grant select on public.my_listings to authenticated;

select private.rebuild_listing_map();
