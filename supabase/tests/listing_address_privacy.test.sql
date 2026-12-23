begin;

create extension if not exists pgtap with schema extensions;

select plan(39);

create temporary table fixture as
select
  'c1000000-0000-4000-8000-000000000001'::uuid as id,
  'c1000000-0000-4000-8000-000000000002'::uuid as twin_id,
  'af400000-0000-4000-8000-000000000001'::uuid as owner_id,
  'af400000-0000-4000-8000-000000000002'::uuid as other_id,
  'af400000-0000-4000-8000-000000000003'::uuid as admin_id,
  'af400000-0000-4000-8000-000000000004'::uuid as test_admin_id,
  45.7541234::double precision as latitude,
  21.2257891::double precision as longitude;

insert into auth.users (id, email)
select owner_id, 'address-owner@example.test' from fixture
union all select other_id, 'address-other@example.test' from fixture
union all select admin_id, 'address-admin@example.test' from fixture
union all select test_admin_id, 'address-test-admin@example.test' from fixture;
update public.user_roles set role = 'admin'
where user_id in (select admin_id from fixture union all select test_admin_id from fixture);
select private.set_test_account((select test_admin_id from fixture), true);

insert into public.listings (
  id, owner_id, status, transaction, title, street_label, city, rooms, area_m2, price, currency,
  latitude, longitude, published_at
)
select listing_id, owner_id, 'approved', 'sale', 'Apartament', 'Str. Gheorghe Lazăr, 12, bl. C3, ap. 4', 'Timișoara',
  2, 50, 90000, 'EUR', latitude, longitude, now()
from fixture, unnest(array[id, twin_id]) as listing_id;

grant select on fixture to anon, authenticated;

create function pg_temp.sign_in(p_user_id uuid, p_role text default 'user') returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.metres(p_latitude double precision, p_longitude double precision, q_latitude double precision, q_longitude double precision)
returns double precision language sql as $$
  select extensions.st_distance(
    extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography,
    extensions.st_setsrid(extensions.st_makepoint(q_longitude, q_latitude), 4326)::extensions.geography
  );
$$;

select results_eq(
  $$ select label, private.listing_public_street(label) from unnest(array[
    'Str. Gheorghe Lazăr, 12', 'Strada Florilor 12', 'Str. Florilor 12A', 'Str. Florilor C3', 'Str. Florilor nr doi',
    'B-dul Eroilor nr.3', 'Aleea Studenților bl.C3, sc.B, ap.4', 'Aleea Studenților bloc C3 ap 4', 'Strada I. L. Caragiale 9',
    'Str. 1 Decembrie 1918 nr. 12', 'Str. 1 Decembrie 12', 'Calea 13 Septembrie 100', 'Şos. Ştefan cel Mare 9',
    'Bd. 1 Mai 1802', 'Str. 16 Decembrie 1989, 7', 'Str. Florilor nmr 12'
  ]) as label $$,
  $$ values
    ('Str. Gheorghe Lazăr, 12', 'Str. Gheorghe Lazăr'), ('Strada Florilor 12', 'Strada Florilor'),
    ('Str. Florilor 12A', 'Str. Florilor'), ('Str. Florilor C3', 'Str. Florilor'), ('Str. Florilor nr doi', 'Str. Florilor'),
    ('B-dul Eroilor nr.3', 'B-dul Eroilor'), ('Aleea Studenților bl.C3, sc.B, ap.4', 'Aleea Studenților'),
    ('Aleea Studenților bloc C3 ap 4', 'Aleea Studenților'), ('Strada I. L. Caragiale 9', 'Strada I. L. Caragiale'),
    ('Str. 1 Decembrie 1918 nr. 12', 'Str. 1 Decembrie 1918'), ('Str. 1 Decembrie 12', 'Str. 1 Decembrie'),
    ('Calea 13 Septembrie 100', 'Calea 13 Septembrie'), ('Şos. Ştefan cel Mare 9', 'Şos. Ştefan cel Mare'),
    ('Bd. 1 Mai 1802', 'Bd. 1 Mai'), ('Str. 16 Decembrie 1989, 7', 'Str. 16 Decembrie 1989'),
    ('Str. Florilor nmr 12', 'Str. Florilor') $$,
  'The number, block, staircase and flat are removed and dated names keep their date'
);
select is_empty(
  $$ select label from unnest(array[
    'Florilor 12', 'Str.Florilor12', 'Str. Florilor 12 bis', 'Str. Florilor doisprezece', 'Str. Florilor douăzeci și trei',
    'Str. Florilor ¹²', 'Str. Regimentul 5 Vânători 3', 'Str. Nr. 5', 'Str. Florilor vizavi de Lidl',
    'Str. Trandafirilor numaru 12', 'Zona Kaufland', '12', '',
    'Str. Florilor doispe', 'Str. Florilor paișpe', 'Str. Florilor xii', 'Str. Florilor C bis', 'Str. Florilor Complex Avantgarden',
    'Str. Florilor Turnul Alfa', 'Str. Florilor in spate la Lidl', 'Str. Florilor vis a vis de Lidl', 'Str. Florilor in fata scolii'
  ]) as label where private.listing_public_street(label) is not null $$,
  'A street that cannot be separated safely is not shown'
);

select is(
  (select count(*) from generate_series(1, 5000) as sample
   cross join lateral (
     select gen_random_uuid() as id, 43.6 + random() * 4.6 as latitude, 20.3 + random() * 9.4 as longitude where sample > 0
   ) as home
   cross join lateral (select private.listing_public_point(home.id, home.latitude, home.longitude) as centre) as area
   where pg_temp.metres(home.latitude, home.longitude, area.centre[1], area.centre[0]) > 300),
  0::bigint, 'The exact point is always inside the public area'
);
select is(
  (select max(pg_temp.metres(first.centre[1], first.centre[0], second.centre[1], second.centre[0])) < 0.001
   from (
     select id, floor(latitude * 111320 / 300) as cell_row
     from (select id, 45.7541234 as latitude from generate_series(1, 200), lateral (select gen_random_uuid() as id) as ids) as listing
   ) as listing
   cross join lateral (select private.listing_public_point(listing.id, (listing.cell_row + 0.05) * 300 / 111320, 21.2257891) as centre) as first
   cross join lateral (select private.listing_public_point(listing.id, (listing.cell_row + 0.95) * 300 / 111320, 21.2257891) as centre) as second),
  true, 'Two homes at opposite edges of a cell get the same centre, so no average can tell them apart'
);

select ok(
  not has_column_privilege(role, 'public.listings', col, 'SELECT'),
  format('%s cannot select or filter by listings.%s', role, col)
)
from unnest(array['anon', 'authenticated']) as role, unnest(array['street_label', 'latitude', 'longitude']) as col;
select ok(
  not has_column_privilege('authenticated', 'public.listings', col, 'INSERT')
    and not has_column_privilege('authenticated', 'public.listings', col, 'UPDATE'),
  format('Owners cannot write listings.%s', col)
)
from unnest(array['public_street', 'public_latitude', 'public_longitude']) as col;
select ok(not has_table_privilege('anon', 'public.my_listings', 'SELECT'), 'Visitors have no exact view');

set local role anon;
select throws_ok($$ select street_label from public.listings $$, '42501', null, 'A visitor cannot read the typed address');
select throws_ok(
  $$ select id from public.listings where latitude > 45.75 $$, '42501', null, 'A visitor cannot filter by the exact point'
);
select throws_ok(
  $$ select id from public.listings order by longitude $$, '42501', null, 'A visitor cannot sort by the exact point'
);
select throws_ok(
  $$ select private.listing_exact_address((select id from fixture)) $$, '42501', null, 'A visitor cannot call the exact address'
);
select throws_ok(
  $$ select private.listing_public_point((select id from fixture), 45, 21) $$, '42501', null, 'A visitor cannot call the area function'
);
select results_eq(
  $$ select shown.street_label, shown.latitude <> fixture.latitude and shown.longitude <> fixture.longitude,
       pg_temp.metres(shown.latitude, shown.longitude, fixture.latitude, fixture.longitude) between 1 and 300
     from public.public_listings as shown join fixture on fixture.id = shown.id $$,
  $$ values ('Str. Gheorghe Lazăr'::text, true, true) $$, 'A visitor gets the street and the centre of the area'
);
select is(
  (select count(*) from public.public_listings
   where latitude = (select latitude from fixture) or longitude = (select longitude from fixture)),
  0::bigint, 'The exact point matches nothing in the public view'
);
select ok(
  (select extensions.st_distance(
      location_3857,
      extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint(public_longitude, public_latitude), 4326), 3857)
    ) < 0.01 from public.listings where id = (select id from fixture)),
  'The map uses the centre of the area'
);
select isnt(
  (select latitude from public.public_listings where id = (select id from fixture)),
  (select latitude from public.public_listings where id = (select twin_id from fixture)),
  'Two listings of the same home do not overlap on the map'
);

set local role authenticated;
select pg_temp.sign_in((select other_id from fixture));
select throws_ok(
  $$ select street_label, latitude, longitude from public.listings $$, '42501', null, 'Another account cannot read the exact address'
);
select throws_ok(
  $$ select id from public.listings where latitude > 45.75 $$, '42501', null, 'Another account cannot filter by the exact point'
);
select is_empty(
  $$ select id from public.my_listings where id = (select id from fixture) $$, 'Another account does not find it in its listings'
);
select throws_ok(
  $$ select private.listing_exact_address((select id from fixture)) $$, '42501', null, 'The address function is closed to another account'
);
select is_empty(
  $$ select id from public.moderation_listings $$, 'Another account cannot read the moderation view'
);
select throws_ok(
  $$ select public.get_listing_smart_check((select id from fixture)) $$, '42501', 'listing_unavailable',
  'Another account cannot start a Smart Check from the listing'
);
insert into public.favorite_listings (listing_id) select id from fixture;
select is(
  (select count(*) from public.list_my_favorite_listings(10) as saved where to_jsonb(saved)::text ~ '(Lazăr|45\.7|21\.2)'),
  0::bigint, 'The favourites give no address or point'
);

select pg_temp.sign_in((select owner_id from fixture));
select results_eq(
  $$ select street_label, latitude, longitude, public_street from public.my_listings where id = (select id from fixture) $$,
  $$ select 'Str. Gheorghe Lazăr, 12, bl. C3, ap. 4'::text, latitude, longitude, 'Str. Gheorghe Lazăr'::text from fixture $$,
  'The owner reads the exact address'
);
select ok(
  (select to_jsonb(checked) ->> 'latitude' = (select latitude::text from fixture)
   from (select (public.get_listing_smart_check((select id from fixture)) ->> 'latitude') as latitude) as checked),
  'The Smart Check of the owner uses the exact point'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select results_eq(
  $$ select street_label, latitude, longitude from public.moderation_listings where id = (select id from fixture) $$,
  $$ select 'Str. Gheorghe Lazăr, 12, bl. C3, ap. 4'::text, latitude, longitude from fixture $$,
  'An admin reads the exact address'
);
select throws_ok(
  $$ select latitude from public.listings $$, '42501', null, 'An admin reads it only through the moderation view'
);
select pg_temp.sign_in((select test_admin_id from fixture), 'admin');
select is_empty(
  $$ select id from public.moderation_listings where id = (select id from fixture) $$, 'A test admin does not see a real listing'
);
select throws_ok(
  $$ select private.listing_exact_address((select id from fixture)) $$, '42501', null, 'The address function is closed to a test admin'
);

reset role;
create temporary table area as
select public_latitude, public_longitude from public.listings where id = (select id from fixture);

do $$
declare
  step integer;
begin
  for step in 1..40 loop
    update public.listings
    set latitude = 45.7541234 + 0.00004 * (step % 7 - 3), longitude = 21.2257891 + 0.00004 * (step % 5 - 2)
    where id = 'c1000000-0000-4000-8000-000000000001';
    if not exists (
      select 1 from public.listings join area using (public_latitude, public_longitude)
      where listings.id = 'c1000000-0000-4000-8000-000000000001'
    ) then
      raise exception 'moved at step %', step;
    end if;
  end loop;
end;
$$;
select results_eq(
  $$ select public_latitude, public_longitude from public.listings where id = (select id from fixture) $$,
  $$ select * from area $$, 'Forty small corrections of the pin leave the public area in place'
);
update public.listings set public_latitude = 1, public_street = 'Str. Falsă, 1' where id = (select id from fixture);
select results_eq(
  $$ select public_latitude, public_street from public.listings where id = (select id from fixture) $$,
  $$ select public_latitude, 'Str. Gheorghe Lazăr'::text from area $$, 'The public columns are always derived'
);
update public.listings set latitude = 45.79, street_label = 'Florilor 7' where id = (select id from fixture);
select ok(
  (select public_street is null
     and pg_temp.metres(public_latitude, public_longitude, latitude, longitude) <= 300
   from public.listings where id = (select id from fixture)),
  'A real move takes the area along and an unclear street disappears'
);

select * from finish();
rollback;
