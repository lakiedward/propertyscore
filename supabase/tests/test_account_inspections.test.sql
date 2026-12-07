begin;

create extension if not exists pgtap with schema extensions;

select plan(37);

delete from public.inspections;
delete from public.inspector_profiles;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('af100000-0000-4000-8000-000000000001', 'booking-fixture-qa-client@example.test', '{"full_name":"Client Test","phone":"0722111111"}'),
  ('af100000-0000-4000-8000-000000000002', 'booking-fixture-real-client@example.test', '{"full_name":"Client Real","phone":"0722222222"}'),
  ('af100000-0000-4000-8000-000000000003', 'booking-fixture-qa-inspector@example.test', '{}'),
  ('af100000-0000-4000-8000-000000000004', 'booking-fixture-real-inspector@example.test', '{}'),
  ('af100000-0000-4000-8000-000000000005', 'booking-fixture-qa-admin@example.test', '{}'),
  ('af100000-0000-4000-8000-000000000006', 'booking-fixture-real-admin@example.test', '{}');

update public.user_roles set role = 'admin'
where user_id in ('af100000-0000-4000-8000-000000000005', 'af100000-0000-4000-8000-000000000006');

select private.set_test_account('af100000-0000-4000-8000-000000000001', true);
select private.set_test_account('af100000-0000-4000-8000-000000000003', true);
select private.set_test_account('af100000-0000-4000-8000-000000000005', true);

create temporary table fixture as
select
  (select id from public.cities where slug = 'timisoara') as city_id,
  (date_trunc('week', now() at time zone 'Europe/Bucharest')::date + 7) as monday,
  (
    (date_trunc('week', now() at time zone 'Europe/Bucharest')::date + 7) + time '08:00'
  ) at time zone 'Europe/Bucharest' as slot,
  (select id from public.inspection_form_versions where status = 'published') as form_id,
  (select id from public.consent_versions where status = 'published') as consent_id;
grant select on fixture to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000005","role":"authenticated","user_roles":["admin"]}';

select public.set_inspector('af100000-0000-4000-8000-000000000003', (select city_id from fixture));
select public.set_inspector_weekly_hours(
  'af100000-0000-4000-8000-000000000003', 1::smallint,
  '[{"starts_at":"08:00","ends_at":"17:00"}]'
);

set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000002","role":"authenticated","user_roles":["user"]}';

select is(
  (select has_inspectors from public.inspection_cities() where id = (select city_id from fixture)), false,
  'A city with only a test inspector is closed to a real client'
);
select results_eq(
  $$ select working, free from fixture, lateral public.inspection_slots(city_id, monday, monday) where starts_at = slot $$,
  $$ values (0, 0) $$, 'A real client has no capacity from the test inspector'
);
select throws_ok(
  $$ select * from public.book_inspection('Piața Victoriei 1', (select city_id from fixture),
       45.7580, 21.2246, 'apartment', 60, (select slot from fixture), 'self', '{}', 'card') $$,
  'P0001', 'outside_coverage', 'A real client cannot book in a city served only by a test inspector'
);

set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000001","role":"authenticated","user_roles":["user"]}';

select is(
  (select has_inspectors from public.inspection_cities() where id = (select city_id from fixture)), true,
  'The test inspector opens the city for a test client'
);
select results_eq(
  $$ select working, free from fixture, lateral public.inspection_slots(city_id, monday, monday) where starts_at = slot $$,
  $$ values (1, 1) $$, 'The test client sees the test inspector''s capacity'
);

select id as qa_booking from public.book_inspection('Piața Victoriei 1', (select city_id from fixture),
  45.7580, 21.2246, 'apartment', 60, (select slot from fixture), 'self', '{}', 'card') \gset

select results_eq(
  format($$ select status::text from public.my_inspections() where id = %L $$, :'qa_booking'),
  $$ values ('scheduled') $$, 'The test client can book and see their own inspection'
);

set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000006","role":"authenticated","user_roles":["admin"]}';

select is(public.admin_unassigned_count(), 0, 'An unassigned test inspection does not increase the dashboard badge');
select is_empty(
  $$ select id from public.admin_inspections(now(), now() + interval '30 days', null, true) $$,
  'A live admin does not see test requests in the unassigned queue'
);
select is_empty(
  $$ select id from public.admin_inspections(now(), now() + interval '30 days') $$,
  'A live admin does not see test requests in the calendar'
);
select is_empty(
  format($$ select id from public.inspections where id = %L $$, :'qa_booking'),
  'A live admin also cannot read a test inspection directly'
);
select is_empty(
  format($$ select kind from public.inspection_history(%L) $$, :'qa_booking'),
  'The history RPC respects the same visibility'
);
select throws_ok(
  format($$ select public.inspection_progress(%L) $$, :'qa_booking'),
  'P0001', 'inspection_not_found', 'The live admin cannot fetch progress for a test visit'
);
select is_empty(
  $$ select user_id from public.admin_inspectors((select city_id from fixture)) $$,
  'A live admin does not see test inspectors in the assignment list'
);

select public.set_inspector('af100000-0000-4000-8000-000000000004', (select city_id from fixture));
select public.set_inspector_weekly_hours(
  'af100000-0000-4000-8000-000000000004', 1::smallint,
  '[{"starts_at":"08:00","ends_at":"17:00"}]'
);

set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000002","role":"authenticated","user_roles":["user"]}';

select results_eq(
  $$ select working, free from fixture, lateral public.inspection_slots(city_id, monday, monday) where starts_at = slot $$,
  $$ values (1, 1) $$, 'Test requests do not consume the real inspector''s capacity'
);

select id as real_booking from public.book_inspection('Piața Victoriei 2', (select city_id from fixture),
  45.7580, 21.2246, 'apartment', 60, (select slot from fixture), 'self', '{}', 'card') \gset

set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000005","role":"authenticated","user_roles":["admin"]}';

select is(public.admin_unassigned_count(), 1, 'Dashboard totals count only real requests');
select results_eq(
  $$ select id::text from public.admin_inspections(now(), now() + interval '30 days', null, true) $$,
  format($$ values (%L::text) $$, :'qa_booking'), 'A test admin can find the test booking'
);
select results_eq(
  $$ select user_id::text from public.admin_inspectors((select city_id from fixture)) $$,
  $$ values ('af100000-0000-4000-8000-000000000003') $$, 'A test admin sees the test inspector in the picker'
);
select throws_ok(
  format($$ select public.assign_inspector(%L, 'af100000-0000-4000-8000-000000000004') $$, :'qa_booking'),
  'P0001', 'wrong_city', 'A real inspector cannot be assigned to a test visit'
);
select throws_ok(
  format($$ select public.assign_inspector(%L, 'af100000-0000-4000-8000-000000000004') $$, :'real_booking'),
  '42501', 'forbidden', 'A test admin cannot assign a live inspector to a live visit'
);
select throws_ok(
  format($$ select public.cancel_inspection(%L, 'Cancelled') $$, :'real_booking'),
  '42501', 'forbidden', 'A test admin cannot cancel a live visit'
);
select throws_ok(
  format($$ select public.reschedule_inspection(%L, (select slot from fixture) + interval '3 hours') $$, :'real_booking'),
  '42501', 'forbidden', 'A test admin cannot reschedule a live visit'
);
select throws_ok(
  $$ select public.set_inspector('af100000-0000-4000-8000-000000000002', (select city_id from fixture)) $$,
  '42501', 'forbidden', 'A test admin cannot change the role of a live user'
);
select throws_ok(
  $$ select public.block_user('af100000-0000-4000-8000-000000000002', 'Blocked') $$,
  '42501', 'forbidden', 'A test admin cannot block a live user'
);
select lives_ok(
  format($$ select public.assign_inspector(%L, 'af100000-0000-4000-8000-000000000003') $$, :'qa_booking'),
  'A test admin can assign a test inspector to a test visit'
);

set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000006","role":"authenticated","user_roles":["admin"]}';

select throws_ok(
  format($$ select public.assign_inspector(%L, 'af100000-0000-4000-8000-000000000003') $$, :'real_booking'),
  'P0001', 'wrong_city', 'A live admin cannot assign a test inspector to a live visit'
);
select throws_ok(
  format($$ select public.assign_inspector(%L, 'af100000-0000-4000-8000-000000000003') $$, :'qa_booking'),
  '42501', 'forbidden', 'A live admin cannot assign a test inspector to a test visit'
);
select throws_ok(
  format($$ select public.unassign_inspector(%L) $$, :'qa_booking'),
  '42501', 'forbidden', 'A live admin cannot unassign a test inspector from a test visit'
);
select lives_ok(
  format($$ select public.assign_inspector(%L, 'af100000-0000-4000-8000-000000000004') $$, :'real_booking'),
  'A live admin can still assign a live inspector to a live visit'
);

set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000003","role":"authenticated","user_roles":["inspector"]}';

select results_eq(
  $$ select id::text from public.inspector_agenda(now(), now() + interval '30 days') $$,
  format($$ values (%L::text) $$, :'qa_booking'), 'The test inspector sees the assigned visit in the field agenda'
);
select results_eq(
  format($$ select id::text from public.inspector_workspace(%L) $$, :'qa_booking'),
  format($$ values (%L::text) $$, :'qa_booking'), 'The test inspector can open the assigned visit'
);

reset role;

select throws_ok(
  $$ select private.set_test_account('af100000-0000-4000-8000-000000000001', false) $$,
  'P0001', 'test_account_has_active_assignment', 'Unmarking a client cannot split an active test assignment'
);
select throws_ok(
  $$ select private.set_test_account('af100000-0000-4000-8000-000000000003', false) $$,
  'P0001', 'test_account_has_active_assignment', 'Unmarking an inspector cannot split an active test assignment'
);
select throws_ok(
  $$ select private.set_test_account('af100000-0000-4000-8000-000000000002', true) $$,
  'P0001', 'test_account_has_active_assignment', 'Marking a client cannot split an active live assignment'
);
select throws_ok(
  $$ select private.set_test_account('af100000-0000-4000-8000-000000000004', true) $$,
  'P0001', 'test_account_has_active_assignment', 'Marking an inspector cannot split an active live assignment'
);
select ok(
  private.is_test_account('af100000-0000-4000-8000-000000000001')
    and not private.is_test_account('af100000-0000-4000-8000-000000000004'),
  'A refused marker change keeps both account scopes'
);

update public.inspections
set form_version_id = (select form_id from fixture), consent_version_id = (select consent_id from fixture)
where id in (:'qa_booking', :'real_booking');

set local role authenticated;
set local request.jwt.claims = '{"sub":"af100000-0000-4000-8000-000000000006","role":"authenticated","user_roles":["admin"]}';

select is((select inspection_count from public.inspection_form_version_usage()
  where form_version_id = (select form_id from fixture)), 1, 'Form version usage omits the test visit');
select is((select inspection_count from public.consent_version_usage()
  where consent_version_id = (select consent_id from fixture)), 1, 'Consent version usage omits the test visit');

select * from finish();
rollback;
