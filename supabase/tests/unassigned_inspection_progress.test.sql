begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'a0000000-0000-4000-8000-000000000006'::uuid as elena_id,
  (
    select id from public.inspections
    where inspector_id = 'a0000000-0000-4000-8000-000000000005' and status = 'inspector_assigned'
    order by starts_at
    limit 1
  ) as id;

grant select on fixture to authenticated;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.inspector_of_visit() returns uuid language sql security definer as $$
  select inspector_id from public.inspections where id = (select id from fixture);
$$;

update public.inspections set requested_by = (select ion_id from fixture) where id = (select id from fixture);

select is(pg_temp.inspector_of_visit(), (select mihai_id from fixture), 'The visit starts assigned to an inspector');

set local role authenticated;
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select lives_ok(
  $$ select public.inspection_progress((select id from fixture)) $$, 'The assigned inspector reads the progress'
);
select pg_temp.sign_in((select elena_id from fixture), 'inspector');
select throws_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'An active inspector does not read the progress of a visit assigned to someone else'
);

reset role;
update public.inspections set status = 'scheduled', inspector_id = null, assigned_at = null
where id = (select id from fixture);
select is(pg_temp.inspector_of_visit(), null, 'The visit has no inspector');

set local role authenticated;
select pg_temp.sign_in((select elena_id from fixture), 'inspector');
select throws_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'An active inspector does not read the progress of a visit without an inspector'
);
select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'The client does not read the progress of a visit without an inspector'
);
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select lives_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'The admin reads the progress of a visit without an inspector'
);
select lives_ok(
  $$ select public.cancel_inspection((select id from fixture), 'Verificare') $$, 'The admin cancels the visit'
);
select lives_ok(
  $$ select public.inspection_progress((select id from fixture)) $$, 'The admin reads the progress of a cancelled visit'
);

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select throws_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'The inspector who had the visit does not read the progress after the cancellation'
);
select pg_temp.sign_in((select elena_id from fixture), 'inspector');
select throws_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'Another active inspector does not read the progress of a cancelled visit'
);

reset role;
select private.set_test_account((select ion_id from fixture), true);
set local role authenticated;
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select throws_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'An admin does not read the progress of a visit from the other account group'
);

select * from finish();
rollback;
