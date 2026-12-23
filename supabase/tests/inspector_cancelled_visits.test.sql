begin;

create extension if not exists pgtap with schema extensions;

select plan(29);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  (select user_id from public.inspector_profiles join auth.users on users.id = user_id where email = 'mihai.inspector@example.test') as mihai_id,
  (select user_id from public.inspector_profiles join auth.users on users.id = user_id where email = 'elena.inspector@example.test') as elena_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  ((now() at time zone 'Europe/Bucharest')::date + time '23:59:59') at time zone 'Europe/Bucharest' as day_end;

grant select on fixture to authenticated, anon;

update public.profiles set phone = '+40700000001' where id in (select ion_id from fixture union select mihai_id from fixture);

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.assign_visit(p_starts_at timestamptz) returns void language sql security definer as $$
  delete from public.inspection_events where inspection_id = (select id from fixture);
  update public.inspections
  set status = 'inspector_assigned', inspector_id = (select mihai_id from fixture), assigned_at = now(),
    cancelled_at = null, cancelled_by = null, cancel_reason = null, cancel_code = null,
    starts_at = p_starts_at, ends_at = p_starts_at + interval '2 hours',
    requested_by = (select ion_id from fixture)
  where inspections.id = (select id from fixture);
  insert into public.inspection_events (inspection_id, kind, details)
  values ((select id from fixture), 'assigned', jsonb_build_object('inspector_id', (select mihai_id from fixture)));
$$;

create function pg_temp.set_times(p_starts_at timestamptz, p_cancelled_at timestamptz) returns void language sql security definer as $$
  update public.inspections
  set starts_at = p_starts_at, ends_at = p_starts_at + interval '2 hours', cancelled_at = p_cancelled_at
  where inspections.id = (select id from fixture);
$$;

create function pg_temp.set_code(p_code public.inspection_cancel_code) returns void language sql security definer as $$
  update public.inspections set cancel_code = p_code where inspections.id = (select id from fixture);
$$;

create function pg_temp.seen() returns setof boolean language sql as $$
  select is_cancelled_by_client from public.inspector_cancelled_visits() where id = (select id from fixture);
$$;

set local role anon;
select throws_ok($$ select * from public.inspector_cancelled_visits() $$, '42501', null, 'A visitor cannot list cancelled visits');
select throws_ok($$ select public.inspector_visit_outcome((select id from fixture)) $$, '42501', null, 'A visitor cannot ask about a visit');

set local role authenticated;
select pg_temp.assign_visit(now() + interval '10 minutes');
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is_empty($$ select * from pg_temp.seen() $$, 'A valid visit is not listed as cancelled');
select is(public.inspector_visit_outcome((select id from fixture)), 'assigned', 'The visit is still theirs');

select pg_temp.sign_in((select ion_id from fixture), 'user');
select lives_ok($$ select public.cancel_inspection((select id from fixture)) $$, 'The client cancels 10 minutes before');
select is_empty($$ select * from pg_temp.seen() $$, 'The client does not read the list of the inspector');
select is(public.inspector_visit_outcome((select id from fixture)), null, 'The client gets no outcome');

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select results_eq($$ select * from pg_temp.seen() $$, $$ values (true) $$, 'The inspector sees that the client cancelled');
select is(public.inspector_visit_outcome((select id from fixture)), 'cancelled_by_client', 'An open file can say why it closed');
select is_empty(
  $$ select * from public.inspector_agenda(now() - interval '1 day', now() + interval '2 days') where id = (select id from fixture) $$,
  'The agenda itself does not change'
);
select ok(
  (select not (to_jsonb(visit) ?| array['access_phone', 'access_name', 'access_notes', 'access_tags']) from public.inspector_cancelled_visits() as visit limit 1),
  'No phone or access notes are returned'
);

select pg_temp.sign_in((select elena_id from fixture), 'inspector');
select is_empty($$ select * from pg_temp.seen() $$, 'Another inspector does not see it');
select is(public.inspector_visit_outcome((select id from fixture)), null, 'Another inspector gets no outcome');

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select pg_temp.set_times((select day_end from fixture), (select day_end from fixture) - interval '23 hours 59 minutes');
select isnt_empty($$ select * from pg_temp.seen() $$, 'It stays until the day of the visit ends');
select pg_temp.set_times((select day_end from fixture) - interval '24 hours', now() - interval '24 hours');
select is_empty($$ select * from pg_temp.seen() $$, 'The next day it is gone');
select pg_temp.set_times(now() + interval '23 hours 59 minutes', now());
select isnt_empty($$ select * from pg_temp.seen() $$, 'Cancelled less than 24 hours before, it is listed');
select pg_temp.set_times((select day_end from fixture) + interval '24 hours', (select day_end from fixture) - interval '1 minute');
select is_empty($$ select * from pg_temp.seen() $$, 'Cancelled at least 24 hours before, it is not listed');

select pg_temp.set_times(now(), now());
select pg_temp.set_code('consent_refused');
select is_empty($$ select * from pg_temp.seen() $$, 'A visit the inspector closed is not listed');
select is(public.inspector_visit_outcome((select id from fixture)), 'consent_refused', 'The outcome keeps the refused agreement apart');

select pg_temp.assign_visit(now() + interval '10 minutes');
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select lives_ok($$ select public.cancel_inspection((select id from fixture), 'Fără inspector') $$, 'An administrator cancels');
select results_eq(
  $$ select client_phone is not null, inspector_phone is not null from public.admin_cancelled_inspections() where id = (select id from fixture) $$,
  $$ values (false, true) $$, 'For a late cancellation the administrator gets only the phone of the inspector'
);
select pg_temp.set_code('consent_refused');
select results_eq(
  $$ select client_phone is not null, inspector_phone is not null from public.admin_cancelled_inspections() where id = (select id from fixture) $$,
  $$ values (true, false) $$, 'After a refused agreement the administrator gets only the phone of the client'
);
select pg_temp.set_code('cancelled_by_admin');
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select results_eq($$ select * from pg_temp.seen() $$, $$ values (false) $$, 'The inspector sees it was the office');
select is(public.inspector_visit_outcome((select id from fixture)), 'closed_by_office', 'The outcome names the office');

select pg_temp.assign_visit(now() + interval '10 minutes');
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select lives_ok($$ select public.unassign_inspector((select id from fixture)) $$, 'The visit is taken from the inspector');
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is(public.inspector_visit_outcome((select id from fixture)), 'no_longer_assigned', 'The outcome says it is no longer theirs');
select pg_temp.sign_in((select mihai_id from fixture), 'user');
select is(public.inspector_visit_outcome((select id from fixture)), null, 'Without the role there is no outcome');
select is_empty($$ select * from public.inspector_cancelled_visits() $$, 'Without the role there is no list');

reset role;
delete from public.inspection_events where inspection_id = (select id from fixture);
insert into public.inspection_events (inspection_id, kind, details)
select id, 'assigned', jsonb_build_object('inspector_id', mihai_id, 'previous_inspector_id', elena_id) from fixture;
select is(
  private.assigned_inspector_of((select id from fixture)), (select mihai_id from fixture),
  'After a change of inspector recorded before the cancellation kept a name, the last one counts'
);

select * from finish();
rollback;
