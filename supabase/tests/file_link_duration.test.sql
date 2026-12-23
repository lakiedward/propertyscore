begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  'd0000000-0000-4000-8000-000000000005/question/room.webp' as photo,
  'd0000000-0000-4000-8000-000000000005/question/draft.webp' as draft;

update public.inspections
set status = 'in_progress', inspector_id = (select mihai_id from fixture), started_at = now(),
  form_version_id = (select id from public.inspection_form_versions where status = 'published'),
  consent_version_id = (select id from public.consent_versions where status = 'published')
where id = (select id from fixture);

insert into storage.objects (bucket_id, name, metadata)
select 'inspection-media', name, '{"mimetype": "image/webp", "size": 1000}'
from fixture, unnest(array[photo, draft]) as names (name);

insert into public.inspection_media (inspection_id, question_id, kind, path, mime_type, size_bytes)
select id, (select id from public.inspection_form_questions where form_version_id =
  (select id from public.inspection_form_versions where status = 'published') limit 1), 'photo', photo, 'image/webp', 1000
from fixture;

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.seen_during(p_operation text) returns integer language sql as $$
  select set_config('storage.operation', p_operation, true);
  select count(*)::integer from storage.objects where bucket_id = 'inspection-media' and name like (select id from fixture)::text || '/question/%';
$$;

set local role anon;
select throws_ok(
  $$ select public.readable_inspection_files(array['x']) $$, '42501', null, 'A visitor cannot ask which files are readable'
);

set local role authenticated;
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is(pg_temp.seen_during('storage.object.sign'), 0, 'An inspector cannot sign a link of their own duration');
select is(pg_temp.seen_during('storage.object.sign_many'), 0, 'Nor several at once');
select is(pg_temp.seen_during('storage.object.get_authenticated'), 0, 'Nor read the file around the links');
select is(pg_temp.seen_during('storage.object.copy'), 0, 'Nor copy it');
select is(pg_temp.seen_during('storage.object.delete_many'), 2, 'They find the files they may delete');
select bag_eq(
  $$ select public.readable_inspection_files(array[(select photo from fixture), (select draft from fixture), (select id from fixture)::text || '/question/missing.webp']) $$,
  $$ select unnest(array[photo, draft]) from fixture $$,
  'The server signs only files that exist and belong to their visit'
);
select set_config('storage.allow_delete_query', 'true', true);
select results_eq(
  $$ with deleted as (
       delete from storage.objects where bucket_id = 'inspection-media' and name like (select id from fixture)::text || '/question/%' returning name
     ) select name from deleted $$,
  $$ select draft from fixture $$, 'Only the file that is not registered can be deleted'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select is(pg_temp.seen_during('storage.object.sign_many'), 0, 'An administrator cannot sign a link of their own duration');
select is(
  (select count(*)::integer from public.readable_inspection_files(array[(select photo from fixture)])), 1, 'The server signs the file for them'
);

select pg_temp.sign_in((select ion_id from fixture), 'user');
select is(pg_temp.seen_during('storage.object.sign_many'), 0, 'A client cannot sign a link');
select is_empty(
  $$ select public.readable_inspection_files(array[(select photo from fixture)]) $$, 'And the server signs nothing for them'
);

reset role;
update public.user_roles set role = 'admin' where user_id = 'a0000000-0000-4000-8000-000000000001';
select private.set_test_account((select admin_id from fixture), true);
set local role authenticated;
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select is_empty(
  $$ select public.readable_inspection_files(array[(select photo from fixture)]) $$, 'A test administrator gets no link to the file of a real client'
);
reset role;
select is_empty(
  $$ select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('SELECT', 'ALL')
     and qual like '%online-report-pdfs%' $$,
  'No account signs report PDFs by itself'
);

select * from finish();
rollback;
