begin;

create extension if not exists pgtap with schema extensions;

select plan(19);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner-order@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'other-order@example.test');

insert into public.listings (
  id, owner_id, status, transaction, title, street_label, city, rooms, area_m2, price, currency,
  latitude, longitude, published_at
) values (
  'c0000000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'approved', 'sale',
  'Apartament central', 'Str. Mare, 1', 'Sibiu', 2, 50, 90000, 'EUR', 45.79831234567, 24.15201234567, now()
);

update public.score_snapshots set status = 'failed', finished_at = now(), error_code = 'test_setup'
where status = 'building';
update public.score_snapshots set status = 'superseded' where status = 'ready';

select id as sibiu_id from public.cities where slug = 'sibiu' \gset
select private.build_grid_cells(:'sibiu_id', 175);
select private.start_score_snapshot('2026-12-01') as snapshot_id \gset
select private.seed_cell_scores(:'snapshot_id', :'sibiu_id');
update private.cell_scores set categories = '{"green": 60}'::jsonb where snapshot_id = :'snapshot_id';
select private.compute_overall_scores(:'snapshot_id');
select private.compute_snapshot_stats(:'snapshot_id');
update public.score_snapshots set status = 'ready', finished_at = now(), source_dates = '{"osm": "2026-10-31"}'
where id = :'snapshot_id';

set local role anon;
select throws_ok($$ select public.get_listing_smart_check('c0000000-0000-4000-8000-000000000001') $$, '42501', null, 'No anonymous selector');
select throws_ok($$ select public.create_listing_online_report('c0000000-0000-4000-8000-000000000001', now(), 'en') $$, '42501', null, 'No anonymous order');

set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select throws_ok($$ select public.get_listing_smart_check('c0000000-0000-4000-8000-000000000001') $$, '42501', 'listing_unavailable', 'No other owner selector');
select throws_ok($$ select public.create_listing_online_report('c0000000-0000-4000-8000-000000000001', (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'), 'en') $$, '42501', 'listing_unavailable', 'No other owner order');

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
select throws_ok($$ select public.create_listing_online_report('c0000000-0000-4000-8000-000000000001', now() - interval '1 day', 'ro') $$,
  'P0001', 'listing_changed', 'Stale listing requires reconfirmation');
select throws_ok($$ select public.create_listing_online_report('c0000000-0000-4000-8000-000000000001', (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'), 'en') $$, 'P0001', 'payment_required', 'Unlimited access required');

reset role;
insert into public.smartcheck_unlimited_accounts(user_id) values ('11111111-1111-1111-1111-111111111111');

set local role authenticated;
select public.create_listing_online_report(id, updated_at, 'en', 3::smallint, 53.5, 0::smallint, 4::smallint, false, 1991::smallint) as rid,
  updated_at as version from public.listings where id = 'c0000000-0000-4000-8000-000000000001' \gset
select ok((select r.latitude = l.latitude and r.longitude = l.longitude and r.address_text = 'Str. Mare, 1, Sibiu'
  and r.locale = 'en' and r.declared_rooms = 3 and r.declared_floor = 0 and not r.declared_has_elevator
  and r.declared_area_m2 = 53.5 and r.declared_building_floors = 4 and r.declared_construction_year = 1991
  from public.online_reports r cross join public.my_listings l where r.id = :'rid' and l.id = 'c0000000-0000-4000-8000-000000000001'),
  'Exact location and order details');
select public.create_listing_online_report(id, updated_at, 'en', p_request_id => 'f0000000-0000-4000-8000-000000000003') as requested
from public.listings where id = 'c0000000-0000-4000-8000-000000000001' \gset
select is(
  public.create_listing_online_report(
    'c0000000-0000-4000-8000-000000000001', now() - interval '1 day', 'en', p_request_id => 'f0000000-0000-4000-8000-000000000003'
  ),
  :'requested'::uuid, 'The same order gives the same report, even after the listing changed'
);
select is(public.get_listing_smart_check('c0000000-0000-4000-8000-000000000001')->'reports', '[]'::jsonb, 'Queued reports excluded');

reset role;
update public.online_reports r set status = 'ready', scoring_version_id = s.scoring_version_id, snapshot_id = s.id,
  overall_score = 0, result = '{"schema_version":1}', generated_at = now()
from public.score_snapshots s where s.id = :'snapshot_id' and r.id = :'rid';

set local role authenticated;
select is(public.get_listing_smart_check('c0000000-0000-4000-8000-000000000001')->'reports',
  (select jsonb_build_array(jsonb_build_object('id', id, 'generated_at', generated_at, 'number', number))
   from public.online_reports where id = :'rid'), 'Only ready report metadata is available');
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Ready stays private');
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', :'rid', true, :'version');
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), true, 'Explicit consent publishes marker');
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', p_publish_existence => false);
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Withdrawal needs neither version nor report');
select is((select status::text from public.online_reports where id = :'rid'), 'ready', 'Withdrawal keeps report');

reset role;
update public.online_reports set location = extensions.st_point(24.15201234567, 45.79831594567, 4326)::extensions.geography
where id = :'rid';

set local role authenticated;
select is(public.get_listing_smart_check('c0000000-0000-4000-8000-000000000001')->'reports', '[]'::jsonb, 'A 40 cm difference excludes the report');
select throws_ok(format('select public.set_listing_smart_check(%L, %L, true, %L)', 'c0000000-0000-4000-8000-000000000001', :'rid', :'version'),
  '42501', 'confirmation_unavailable', 'A 40 cm difference prevents confirmation');

reset role;
insert into public.listings (owner_id, revision_of, transaction, title, street_label, city, rooms, area_m2, price, currency, latitude, longitude)
select owner_id, id, transaction, title, street_label, city, rooms, area_m2, price, currency, latitude, longitude
from public.listings where id = 'c0000000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok($$ select public.get_listing_smart_check('c0000000-0000-4000-8000-000000000001') $$, '42501', 'listing_unavailable', 'Revision blocks selector');
select throws_ok($$ select public.create_listing_online_report('c0000000-0000-4000-8000-000000000001', (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'), 'en') $$, '42501', 'listing_unavailable', 'Revision blocks order');
select is((select count(*) from public.online_reports where owner_id = auth.uid()), 2::bigint, 'Failed attempts create no orders');

select * from finish();
rollback;
