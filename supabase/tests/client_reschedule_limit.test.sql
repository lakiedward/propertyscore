begin;

create extension if not exists pgtap with schema extensions;

select plan(26);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  ((date_trunc('week', now() at time zone 'Europe/Bucharest')::date + 14) + time '11:00') at time zone 'Europe/Bucharest' as free_start,
  ((date_trunc('week', now() at time zone 'Europe/Bucharest')::date + 14) + time '14:00') at time zone 'Europe/Bucharest' as other_start,
  ((date_trunc('week', now() at time zone 'Europe/Bucharest')::date + 14) + time '11:15') at time zone 'Europe/Bucharest' as taken_start;

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.reset_visit(p_starts_at timestamptz, p_requested_by uuid default null) returns void language sql security definer as $$
  update public.inspections
  set status = 'scheduled', inspector_id = null, assigned_at = null, client_moved_at = null,
    cancelled_at = null, cancelled_by = null, cancel_reason = null, cancel_code = null,
    starts_at = p_starts_at, ends_at = p_starts_at + interval '2 hours',
    requested_by = coalesce(p_requested_by, (select ion_id from fixture))
  where inspections.id = (select id from fixture);
$$;

create function pg_temp.moved_at() returns timestamptz language sql security definer as $$
  select client_moved_at from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.rules() returns table (can_reschedule boolean, can_cancel boolean, until timestamptz, blocked_by text)
language sql as $$
  select mine.can_reschedule, mine.can_cancel, mine.reschedule_until, mine.reschedule_blocked_by
  from public.my_inspections() as mine where mine.id = (select id from fixture);
$$;

set local role anon;
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$, '42501', null,
  'A visitor cannot move a visit'
);

set local role authenticated;
select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok($$ select client_moved_at from public.inspections $$, '42501', null, 'The column cannot be read');

select pg_temp.reset_visit(now() + interval '24 hours');
select results_eq(
  $$ select * from pg_temp.rules() $$, $$ values (true, true, now(), null::text) $$,
  'Exactly 24 hours before, the client can still move the visit'
);
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select taken_start from fixture)) $$,
  'P0001', 'slot_taken', 'A time that is not offered is refused'
);
select is(pg_temp.moved_at(), null, 'A failed move is not used up');
select pg_temp.reset_visit((select free_start from fixture));
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$,
  'P0001', 'slot_taken', 'The same time is not a move'
);
select is(pg_temp.moved_at(), null, 'Picking the same time does not use up the move');
select pg_temp.reset_visit(now() + interval '24 hours');
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$,
  'The client moves the visit once'
);
select is(pg_temp.moved_at(), now(), 'The move is recorded');
select results_eq(
  $$ select * from pg_temp.rules() $$, $$ values (false, true, null::timestamptz, 'reschedule_already_used') $$,
  'After the move the client can only cancel'
);
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select other_start from fixture)) $$,
  'P0001', 'reschedule_already_used', 'A second move is refused'
);
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select other_start from fixture), true) $$,
  'P0001', 'reschedule_already_used', 'The admin flag means nothing for a client'
);

select pg_temp.reset_visit(now() + interval '24 hours' - interval '1 second');
select results_eq(
  $$ select * from pg_temp.rules() $$, $$ values (false, true, null::timestamptz, 'reschedule_too_late') $$,
  'Under 24 hours the client can only cancel'
);
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$,
  'P0001', 'reschedule_too_late', 'One second under 24 hours is refused'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$,
  'An admin moves a visit under 24 hours'
);
select is(pg_temp.moved_at(), null, 'The move of an admin does not use the one of the client');
select pg_temp.sign_in((select ion_id from fixture), 'user');
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select other_start from fixture)) $$,
  'The client still has a move after an admin moved the visit'
);
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$,
  'An admin moves a visit after the client did'
);

select pg_temp.reset_visit(now() - interval '1 minute');
select pg_temp.sign_in((select ion_id from fixture), 'user');
select results_eq(
  $$ select * from pg_temp.rules() $$, $$ values (false, false, null::timestamptz, 'inspection_locked') $$,
  'After the start the client can change nothing'
);

select pg_temp.reset_visit(now() + interval '1 minute');
select lives_ok($$ select public.cancel_inspection((select id from fixture)) $$, 'The client cancels until the start');

select pg_temp.reset_visit(now() + interval '2 hours', (select admin_id from fixture));
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$,
  'P0001', 'reschedule_too_late', 'An admin follows the rule of the client for their own booking'
);
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture), true) $$,
  'From the admin screen they move it as an admin'
);
select is(pg_temp.moved_at(), null, 'That move does not count as the move of the client');

select pg_temp.reset_visit(timestamptz '2035-03-25 10:00 Europe/Bucharest');
select pg_temp.sign_in((select ion_id from fixture), 'user');
select is(
  (select until from pg_temp.rules()), timestamptz '2035-03-24 09:00 Europe/Bucharest', 'The limit is 24 real hours in spring'
);
select pg_temp.reset_visit(timestamptz '2035-10-28 10:00 Europe/Bucharest');
select is(
  (select until from pg_temp.rules()), timestamptz '2035-10-27 11:00 Europe/Bucharest', 'The limit is 24 real hours in autumn'
);

reset role;
update public.inspections set status = 'scheduled', inspector_id = null, assigned_at = null,
  cancelled_at = null, cancelled_by = null, cancel_reason = null, cancel_code = null,
  client_moved_at = now(), starts_at = now() + interval '1 hour', ends_at = now() + interval '3 hours'
where inspections.id = (select id from fixture);
select is(
  (select private.client_reschedule_block(inspections) from public.inspections where inspections.id = (select id from fixture)),
  'reschedule_already_used', 'Moved already and late: the first reason is the used move'
);

select * from finish();
rollback;
