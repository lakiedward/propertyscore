begin;

create extension if not exists pgtap with schema extensions;

select plan(42);

delete from public.listings;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('af000000-0000-4000-8000-000000000001', 'account-fixture-qa-owner@example.test', '{}'),
  ('af000000-0000-4000-8000-000000000002', 'account-fixture-real-owner@example.test', '{}'),
  ('af000000-0000-4000-8000-000000000003', 'account-fixture-qa-admin@example.test', '{}'),
  ('af000000-0000-4000-8000-000000000004', 'account-fixture-real-admin@example.test', '{}');

update public.user_roles set role = 'admin'
where user_id in ('af000000-0000-4000-8000-000000000003', 'af000000-0000-4000-8000-000000000004');

insert into public.listings (
  id, owner_id, status, transaction, title, street_label, city, rooms, area_m2, price, currency,
  latitude, longitude, description, submitted_at
)
values
  ('af000000-0000-4000-8000-000000000011', 'af000000-0000-4000-8000-000000000001',
   'pending_approval', 'sale', 'Anunț de test', 'Str. Test, 1', 'Timișoara', 2, 60, 90000, 'EUR', 45.758, 21.2246, 'Descriere.', now()),
  ('af000000-0000-4000-8000-000000000012', 'af000000-0000-4000-8000-000000000002',
   'pending_approval', 'sale', 'Apartament', 'Str. Test, 2', 'Timișoara', 2, 60, 90000, 'EUR', 45.758, 21.2246, 'Descriere.', now()),
  ('af000000-0000-4000-8000-000000000013', 'af000000-0000-4000-8000-000000000001',
   'pending_approval', 'sale', 'Anunț de test nou', 'Str. Test, 3', 'Timișoara', 2, 60, 90000, 'EUR', 45.758, 21.2246, 'Descriere.', now());

update public.listings set status = 'approved', decided_at = now(), published_at = now()
where id in ('af000000-0000-4000-8000-000000000011', 'af000000-0000-4000-8000-000000000012');

create temporary table expected_roles as
select roles.role, count(user_roles.id) as amount, (select count(*) - 2 from auth.users) as total
from unnest(enum_range(null::public.app_role)) as roles (role)
left join public.user_roles on user_roles.role = roles.role
  and user_roles.user_id not in ('af000000-0000-4000-8000-000000000001', 'af000000-0000-4000-8000-000000000003')
group by roles.role;
grant select on expected_roles to authenticated;

create function pg_temp.sample_map_tile(p_zoom integer)
returns bytea
language sql
as $$
  select public.listing_map_tile(
    p_zoom,
    floor((extensions.st_x(listings.location_3857) + 20037508.342789244) / (40075016.685578488 / power(2, p_zoom)))::integer,
    floor((20037508.342789244 - extensions.st_y(listings.location_3857)) / (40075016.685578488 / power(2, p_zoom)))::integer,
    'sale'
  )
  from public.listings where id = 'af000000-0000-4000-8000-000000000012';
$$;
grant execute on function pg_temp.sample_map_tile(integer) to anon;

set local role authenticated;
set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000002","role":"authenticated","user_roles":["user"]}';

insert into public.favorite_listings (listing_id) values ('af000000-0000-4000-8000-000000000011');

select throws_ok(
  $$ insert into private.test_accounts (user_id) values ('af000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'A signed-in client cannot mark an account through the table'
);

reset role;

select private.set_test_account('af000000-0000-4000-8000-000000000001', true);
select private.set_test_account('af000000-0000-4000-8000-000000000001', true);
select private.set_test_account('af000000-0000-4000-8000-000000000003', true);

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok($$ select * from private.test_accounts $$, '42501', null, 'Visitors cannot read the test markers');
select results_eq(
  $$ select id::text from public.listings order by id $$,
  $$ values ('af000000-0000-4000-8000-000000000012') $$,
  'Visitors see only the live listing'
);
select is((select listing_count from public.listing_map_summary('sale') where county_id = 'timis'), 1,
  'Marking an owner removes existing approved listings from public map counts exactly once');
select ok(position(convert_to('af000000-0000-4000-8000-000000000012', 'UTF8') in pg_temp.sample_map_tile(12)) > 0
    and position(convert_to('af000000-0000-4000-8000-000000000011', 'UTF8') in pg_temp.sample_map_tile(12)) = 0,
  'The cached map shows the live pin where two listings originally shared its coordinates');
select ok(position(convert_to('af000000-0000-4000-8000-000000000012', 'UTF8') in pg_temp.sample_map_tile(16)) > 0
    and position(convert_to('af000000-0000-4000-8000-000000000011', 'UTF8') in pg_temp.sample_map_tile(16)) = 0,
  'The high-zoom map also shows only the live pin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000002","role":"authenticated","user_roles":["user"]}';

select is_empty(
  $$ select * from public.list_my_favorite_listings(10) $$,
  'An old favorite no longer reveals a listing from a newly marked account'
);
select is_empty($$ select listing_id from public.favorite_listings $$, 'Direct favorite reads also hide it');

set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000001","role":"authenticated","user_roles":["user"]}';
select is(
  (select count(*)::integer from public.listings where owner_id = auth.uid()), 2,
  'A marked owner keeps access to both approved and pending listings'
);
select results_eq(
  $$ select id::text from public.public_listings order by id $$,
  $$ values ('af000000-0000-4000-8000-000000000012') $$,
  'Even a marked owner sees only live listings in the public feed'
);
select is_empty($$ select id from public.moderation_listings $$, 'A non-admin gets no moderation listings');
insert into public.favorite_listings (listing_id) values ('af000000-0000-4000-8000-000000000011');
select results_eq(
  $$ select listing_id::text, is_available, title from public.list_my_favorite_listings(10) $$,
  $$ values ('af000000-0000-4000-8000-000000000011', true, 'Anunț de test') $$,
  'The owner can still open their saved test listing'
);

set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000004","role":"authenticated","user_roles":["admin"]}';

select throws_ok(
  $$ select private.set_test_account('af000000-0000-4000-8000-000000000001', false) $$,
  '42501', null, 'An application admin cannot remove the test marker'
);
select throws_ok($$ select * from private.test_accounts $$, '42501', null, 'An application admin cannot read the markers');
select results_eq(
  $$ select role, amount, total from public.admin_user_role_counts() order by role $$,
  $$ select role, amount, total from expected_roles order by role $$,
  'Admin role counts and total omit marked accounts'
);
select results_eq(
  $$ select email, total_count from public.admin_list_users('account-fixture-') order by email $$,
  $$ values ('account-fixture-real-admin@example.test', 2::bigint), ('account-fixture-real-owner@example.test', 2::bigint) $$,
  'The live admin user list and its pagination total omit test accounts'
);
select is(
  (select total from public.listing_moderation_counts() where status = 'approved'), 1,
  'The moderation counts omit test listings'
);
select is_empty(
  $$ select id from public.listings where id in ('af000000-0000-4000-8000-000000000011', 'af000000-0000-4000-8000-000000000013') $$,
  'The live admin moderation queue omits test listings'
);
select throws_ok(
  $$ select public.decide_listing('af000000-0000-4000-8000-000000000013', 'approved', '{}', null) $$,
  '42501', 'forbidden', 'A live admin cannot act on a test listing'
);
select throws_ok(
  $$ select public.set_smartcheck_unlimited('account-fixture-qa-owner@example.test', true) $$,
  '42501', 'forbidden', 'A live admin cannot change the Smart Check access of a test account'
);

set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000003","role":"authenticated","user_roles":["admin"]}';

select results_eq(
  $$ select email from public.admin_list_users('account-fixture-') order by email $$,
  $$ values ('account-fixture-qa-admin@example.test'), ('account-fixture-qa-owner@example.test') $$,
  'The QA admin can work with the marked account'
);
select results_eq(
  $$ select id::text from public.moderation_listings where status = 'approved' $$,
  $$ values ('af000000-0000-4000-8000-000000000011') $$,
  'The QA moderation queue lists test approvals and excludes real listings'
);
select throws_ok(
  $$ select public.decide_listing('af000000-0000-4000-8000-000000000012', 'rejected', '{photos}', 'Photo review') $$,
  '42501', 'forbidden', 'A QA admin cannot act on a live listing'
);
select throws_ok(
  $$ select public.set_smartcheck_unlimited('account-fixture-real-owner@example.test', true) $$,
  '42501', 'forbidden', 'A QA admin cannot change the Smart Check access of a live account'
);
select lives_ok(
  $$ select public.decide_listing('af000000-0000-4000-8000-000000000013', 'approved', '{}', null) $$,
  'The QA admin can approve a marked owner''s listing'
);
select is((select listing_count from public.listing_map_summary('sale') where county_id = 'timis'), 1,
  'Newly approved test listings never enter the map totals');

reset role;

select private.set_test_account('af000000-0000-4000-8000-000000000001', false);
select is((select listing_count from public.listing_map_summary('sale') where county_id = 'timis'), 3,
  'Unmarking restores all approved listings to the public map');
select private.set_test_account('af000000-0000-4000-8000-000000000001', true);
delete from auth.users where id = 'af000000-0000-4000-8000-000000000001';
select is((select listing_count from public.listing_map_summary('sale') where county_id = 'timis'), 1,
  'Cascading a test account deletion does not subtract any live listing');
select is_empty(
  $$ select user_id from private.test_accounts where user_id = 'af000000-0000-4000-8000-000000000001' $$,
  'The marker is removed with the account'
);

delete from public.user_roles where role = 'admin' and user_id not in (
  'af000000-0000-4000-8000-000000000003', 'af000000-0000-4000-8000-000000000004'
);

select throws_ok(
  $$ select private.set_test_account('af000000-0000-4000-8000-000000000004', true) $$,
  'P0001', 'last_admin', 'The last live admin cannot be moved to the test group'
);

create temporary table draft_ids (kind text primary key, id uuid not null);
grant select, insert on draft_ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000003","role":"authenticated","user_roles":["admin"]}';

select throws_ok($$ select public.delete_own_account(null) $$,
  'P0001', 'last_admin', 'A live admin does not count as a replacement for the sole QA admin');
select throws_ok($$ select public.create_inspection_form_draft() $$,
  '42501', 'forbidden', 'A QA admin cannot create the shared form draft');
select throws_ok($$ select public.create_consent_draft() $$,
  '42501', 'forbidden', 'A QA admin cannot create the shared consent draft');

set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000004","role":"authenticated","user_roles":["admin"]}';

select throws_ok($$ select public.delete_own_account(null) $$,
  'P0001', 'last_admin', 'A QA admin does not replace the sole live admin');
insert into draft_ids values
  ('form', public.create_inspection_form_draft()),
  ('consent', public.create_consent_draft());

set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000003","role":"authenticated","user_roles":["admin"]}';

select throws_ok(
  $$ update public.inspection_form_versions set points_good = 9 where id = (select id from draft_ids where kind = 'form') $$,
  '42501', 'forbidden', 'A QA admin cannot change the shared form scoring'
);
select throws_ok(
  $$ update public.inspection_form_categories set name_ro = 'QA' where form_version_id = (select id from draft_ids where kind = 'form') $$,
  '42501', 'forbidden', 'A QA admin cannot change shared form categories'
);
select throws_ok(
  $$ update public.inspection_form_questions set text_ro = 'QA' where form_version_id = (select id from draft_ids where kind = 'form') $$,
  '42501', 'forbidden', 'A QA admin cannot change shared form questions'
);
select throws_ok(
  $$ update public.consent_sections set title_ro = 'QA' where consent_version_id = (select id from draft_ids where kind = 'consent') $$,
  '42501', 'forbidden', 'A QA admin cannot change shared consent sections'
);
select throws_ok(
  $$ select public.publish_inspection_form(id) from draft_ids where kind = 'form' $$,
  '42501', 'forbidden', 'A QA admin cannot publish the shared form'
);
select throws_ok(
  $$ select public.publish_consent_version(id) from draft_ids where kind = 'consent' $$,
  '42501', 'forbidden', 'A QA admin cannot publish the shared consent'
);

set local request.jwt.claims = '{"sub":"af000000-0000-4000-8000-000000000004","role":"authenticated","user_roles":["admin"]}';

select lives_ok(
  $$ select public.publish_inspection_form(id) from draft_ids where kind = 'form' $$,
  'A live admin can still publish the shared form'
);
select lives_ok(
  $$ select public.publish_consent_version(id) from draft_ids where kind = 'consent' $$,
  'A live admin can still publish the shared consent'
);

select * from finish();
rollback;
