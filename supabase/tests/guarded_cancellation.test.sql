begin;

create extension if not exists pgtap with schema extensions;

select plan(29);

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

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.set_visit(p_status public.inspection_status, p_inspector_id uuid) returns void
language sql security definer as $$
  update public.inspections
  set status = p_status, inspector_id = p_inspector_id,
    assigned_at = case when p_inspector_id is not null then now() end,
    started_at = case when p_status = 'in_progress' then now() end,
    form_version_id = case when p_status = 'in_progress' then
      (select v.id from public.inspection_form_versions v where v.status = 'published') end,
    consent_version_id = case when p_status = 'in_progress' then
      (select v.id from public.consent_versions v where v.status = 'published') end
  where id = (select id from fixture);
$$;

create function pg_temp.visit_status() returns text language sql security definer as $$
  select status::text from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.cancel_code() returns text language sql security definer as $$
  select cancel_code::text from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.signatures() returns text[] language sql as $$
  select coalesce(array_agg(split_part(path, '/', 3)), '{}')
  from public.inspection_signature_paths((select id from fixture)) as path;
$$;

update public.inspections
set requested_by = (select ion_id from fixture), starts_at = now() + interval '3 days',
  ends_at = now() + interval '3 days' + interval '2 hours'
where id = (select id from fixture);

select has_function('public', 'cancel_inspection', array['uuid', 'text', 'inspection_status'], 'The cancellation takes the seen status');
select hasnt_function('public', 'cancel_inspection', array['uuid', 'text'], 'There is a single cancellation function');
select ok(
  not has_function_privilege('anon', 'public.cancel_inspection(uuid, text, public.inspection_status)', 'EXECUTE'),
  'A visitor cannot call the cancellation'
);
select ok(
  not has_function_privilege('anon', 'public.inspection_signature_paths(uuid)', 'EXECUTE'),
  'A visitor cannot call the signature list'
);

set local role authenticated;
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select pg_temp.set_visit('in_progress', (select mihai_id from fixture));
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), 'Verificare', 'inspector_assigned') $$,
  'P0001', 'inspection_changed', 'A visit that started since the admin read it is not cancelled'
);
select is(pg_temp.visit_status(), 'in_progress', 'The started visit goes on');
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), null, 'in_progress') $$,
  'P0001', 'cancel_reason_required', 'A matching status does not replace the reason'
);
select lives_ok(
  $$ select public.cancel_inspection((select id from fixture), 'Verificare', 'in_progress') $$,
  'The admin cancels a started visit they saw as started'
);
select is(pg_temp.cancel_code(), 'abandoned', 'The started visit is abandoned');
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), 'Verificare', 'in_progress') $$,
  'P0001', 'inspection_locked', 'A cancelled visit answers as closed, not as changed'
);

reset role;
update public.inspections set cancel_code = null, cancelled_at = null, cancel_reason = null, status = 'scheduled'
where id = (select id from fixture);
set local role authenticated;
select pg_temp.set_visit('inspector_assigned', (select mihai_id from fixture));
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), 'Verificare', 'scheduled') $$,
  'P0001', 'inspection_changed', 'A visit that got an inspector since the admin read it is not cancelled'
);
select pg_temp.sign_in((select elena_id from fixture), 'user');
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), 'x', 'scheduled') $$,
  '42501', 'forbidden', 'A stranger does not learn whether the status matches'
);
select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), null, 'scheduled') $$,
  'P0001', 'inspection_changed', 'The check also holds for the client'
);
select lives_ok(
  $$ select public.cancel_inspection((select id from fixture)) $$, 'A call without the status works as before'
);
select is(pg_temp.cancel_code(), 'client_cancelled', 'The visit is cancelled by the client');

reset role;
update public.inspections set cancel_code = null, cancelled_at = null, cancel_reason = null, status = 'scheduled'
where id = (select id from fixture);
insert into storage.objects (bucket_id, name)
select 'inspection-media', id::text || file from fixture,
  unnest(array['/signature/a.png', '/signature/b.png', '/question/photo.webp']) as file;
insert into storage.objects (bucket_id, name)
values ('inspection-media', 'd0000000-0000-4000-8000-0000000000ff/signature/other.png');
set local role authenticated;
select pg_temp.set_visit('inspector_assigned', (select mihai_id from fixture));

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is(pg_temp.signatures(), array['a.png', 'b.png'], 'The assigned inspector gets every signature of the visit and nothing else');
select throws_ok(
  $$ select * from public.inspection_signature_paths('00000000-0000-4000-8000-0000000000aa') $$,
  'P0001', 'inspection_not_found', 'An unknown visit is not found'
);
select pg_temp.sign_in((select elena_id from fixture), 'inspector');
select throws_ok(
  $$ select pg_temp.signatures() $$, 'P0001', 'inspection_not_found', 'Another inspector gets no path'
);
select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok($$ select pg_temp.signatures() $$, '42501', 'forbidden', 'The client gets no path');
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select throws_ok($$ select pg_temp.signatures() $$, '42501', 'forbidden', 'The admin gets no path');
select pg_temp.sign_in((select ion_id from fixture), 'inspector');
select throws_ok(
  $$ select pg_temp.signatures() $$, '42501', 'forbidden', 'An old token with the inspector role gets no path'
);

select pg_temp.set_visit('scheduled', null);
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select throws_ok(
  $$ select pg_temp.signatures() $$, 'P0001', 'inspection_not_found', 'A visit without an inspector gives no path'
);
select pg_temp.set_visit('in_progress', (select mihai_id from fixture));
select throws_ok(
  $$ select pg_temp.signatures() $$, 'P0001', 'inspection_not_startable', 'The signature of a started visit is not listed'
);

select pg_temp.set_visit('inspector_assigned', (select mihai_id from fixture));
reset role;
update public.inspections
set starts_at = date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest',
  ends_at = date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest' + interval '2 hours'
where id = (select id from fixture);
set local role authenticated;
select throws_ok(
  $$ select public.refuse_inspection_consent((select id from fixture)) $$,
  'P0001', 'signature_not_removed', 'The refusal waits for the listed signatures'
);
reset role;
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects
where name in (
  select id::text || '/signature/' || file from fixture, unnest(array['a.png', 'b.png']) as file
);
set local role authenticated;
select is(pg_temp.signatures(), '{}'::text[], 'Nothing is listed after the files are deleted');
select lives_ok(
  $$ select public.refuse_inspection_consent((select id from fixture)) $$, 'The refusal then goes through'
);
select is(pg_temp.cancel_code(), 'consent_refused', 'The visit is closed by the refusal');

reset role;
update public.inspections set cancel_code = null, cancelled_at = null, cancel_reason = null, status = 'scheduled'
where id = (select id from fixture);
select pg_temp.set_visit('inspector_assigned', (select mihai_id from fixture));
update public.inspector_profiles set is_active = false where user_id = (select mihai_id from fixture);
set local role authenticated;
select throws_ok($$ select pg_temp.signatures() $$, '42501', 'forbidden', 'A deactivated inspector gets no path');
set local role anon;
select throws_ok(
  $$ select * from public.inspection_signature_paths((select id from fixture)) $$, '42501', null, 'A visitor gets no path'
);

select * from finish();
rollback;
