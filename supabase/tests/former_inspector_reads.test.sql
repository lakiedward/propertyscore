begin;

create extension if not exists pgtap with schema extensions;

select plan(29);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'a0000000-0000-4000-8000-000000000006'::uuid as elena_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  'd0000000-0000-4000-8000-000000000001'::uuid as own_id,
  'd0000000-0000-4000-8000-000000000005/question/photo.webp'::text as photo,
  (select city_id from public.inspector_profiles where user_id = 'a0000000-0000-4000-8000-000000000005') as city_id,
  (select q.id from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published' and q.key = 'struct-1') as question_id;

update public.inspections
set status = 'completed', inspector_id = (select mihai_id from fixture),
  review_status = 'changes_requested', review_version = 2,
  starts_at = now() - interval '3 days', ends_at = now() - interval '3 days' + interval '2 hours',
  started_at = now() - interval '3 days', submitted_at = now() - interval '2 days',
  changes_requested_at = now() - interval '1 day',
  form_version_id = (select v.id from public.inspection_form_versions v where v.status = 'published'),
  consent_version_id = (select v.id from public.consent_versions v where v.status = 'published')
where inspections.id = (select id from fixture);
update public.inspections set requested_by = (select mihai_id from fixture), inspector_id = null, status = 'scheduled'
where inspections.id = (select own_id from fixture);

insert into public.inspection_consents (
  inspection_id, consent_version_id, language, signer_name, signature_path, sections_snapshot
)
select id, (select v.id from public.consent_versions v where v.status = 'published'), 'ro', 'Ion Țurcanu',
  id::text || '/signature/owner.png', '[]' from fixture;
insert into public.inspection_answers (inspection_id, question_id, answer) select id, question_id, 'good' from fixture;
insert into public.inspection_media (inspection_id, question_id, kind, path, mime_type, size_bytes)
select id, question_id, 'photo', photo, 'image/webp', 1000 from fixture;
insert into public.inspection_review_notes (inspection_id, question_id, round, body, created_by)
select id, question_id, 1, 'Refă poza', admin_id from fixture;
insert into storage.objects (bucket_id, name, metadata)
select 'inspection-media', photo, '{"mimetype": "image/webp", "size": 1000}' from fixture;

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.tables_read() returns text language sql as $$
  select concat_ws(' ',
    (select count(*) from public.inspections where id = (select id from fixture)),
    (select count(*) from public.inspection_consents where inspection_id = (select id from fixture)),
    (select count(*) from public.inspection_answers where inspection_id = (select id from fixture)),
    (select count(*) from public.inspection_media where inspection_id = (select id from fixture)),
    (select count(*) from public.inspection_review_notes where inspection_id = (select id from fixture)),
    (select count(*) from public.readable_inspection_files(array[(select photo from fixture)]))
  );
$$;

create function pg_temp.lists_read() returns text language sql as $$
  select concat_ws(' ',
    (select count(*) from public.inspector_workspace((select id from fixture))),
    (select count(*) from public.inspector_agenda(now() - interval '30 days', now() + interval '30 days')
     where id = (select id from fixture)),
    (select count(*) from public.inspector_history() where id = (select id from fixture))
  );
$$;

create function pg_temp.reads_form() returns boolean language sql as $$
  select exists (select 1 from public.inspection_form_versions)
    or exists (select 1 from public.inspection_form_categories)
    or exists (select 1 from public.inspection_form_questions)
    or exists (select 1 from public.consent_versions);
$$;

create function pg_temp.assigned_to() returns uuid language sql security definer as $$
  select inspector_id from public.inspections where id = (select id from fixture);
$$;

select ok(
  not has_function_privilege('anon', 'private.is_current_inspector()', 'EXECUTE'),
  'A visitor cannot call the check'
);

set local role authenticated;
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is(pg_temp.tables_read(), '1 1 1 1 1 1', 'An active inspector reads the visit, its answers, notes and photo');
select is(pg_temp.lists_read(), '1 1 1', 'An active inspector finds the visit in every list');
select ok(pg_temp.reads_form(), 'An active inspector reads the form');
select lives_ok(
  $$ select public.inspection_progress((select id from fixture)) $$, 'An active inspector reads the progress'
);
select lives_ok(
  $$ select public.save_inspection_answer(
    (select id from fixture), (select question_id from fixture), 'good', 'Refăcut',
    p_changes_requested_at => now() - interval '1 day'
  ) $$,
  'An active inspector works on the requested changes'
);

select pg_temp.sign_in((select elena_id from fixture), 'inspector');
select is(pg_temp.tables_read(), '0 0 0 0 0 0', 'Another inspector reads nothing');
select is(pg_temp.lists_read(), '0 0 0', 'Another inspector has the visit in no list');

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select lives_ok(
  $$ select public.block_user((select mihai_id from fixture), 'Verificare') $$, 'The admin blocks the inspector'
);
select is(pg_temp.assigned_to(), (select mihai_id from fixture), 'The submitted visit stays on the blocked inspector');
select is(pg_temp.tables_read(), '1 1 1 1 1 1', 'The admin still reads everything');

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is(pg_temp.tables_read(), '0 0 0 0 0 0', 'A blocked inspector with an old token reads no table and no file');
select is(pg_temp.lists_read(), '0 0 0', 'A blocked inspector with an old token gets empty lists');
select ok(not pg_temp.reads_form(), 'A blocked inspector with an old token does not read the form');
select throws_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'A blocked inspector with an old token does not read the progress'
);
select is(
  (select count(*)::int from public.inspections where id = (select own_id from fixture)), 1,
  'A blocked inspector still reads a visit they booked for themselves'
);

select pg_temp.sign_in((select ion_id from fixture), 'user');
select is(
  (select count(*)::int from public.inspections where id = (select id from fixture)), 1,
  'The client still reads their visit'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select public.unblock_user((select mihai_id from fixture));
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is(pg_temp.tables_read(), '1 1 1 1 1 1', 'An unblocked inspector reads the visit again');
select is(pg_temp.lists_read(), '1 1 1', 'An unblocked inspector finds the visit in every list again');

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select lives_ok(
  $$ select public.remove_inspector((select mihai_id from fixture)) $$, 'The admin takes the role away'
);
select is(pg_temp.assigned_to(), (select mihai_id from fixture), 'The submitted visit stays on the former inspector');

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is(pg_temp.tables_read(), '0 0 0 0 0 0', 'A former inspector with an old token reads no table and no file');
select is(pg_temp.lists_read(), '0 0 0', 'A former inspector with an old token gets empty lists');
select ok(not pg_temp.reads_form(), 'A former inspector with an old token does not read the form');
select throws_ok(
  $$ select public.inspection_progress((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'A former inspector with an old token does not read the progress'
);
select throws_ok(
  $$ select public.save_inspection_answer((select id from fixture), (select question_id from fixture), 'good') $$,
  '42501', 'forbidden', 'A former inspector with an old token cannot answer'
);

select pg_temp.sign_in((select mihai_id from fixture), 'user');
select is(pg_temp.tables_read(), '0 0 0 0 0 0', 'A former inspector with a new token reads nothing');

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select public.set_inspector((select mihai_id from fixture), (select city_id from fixture));
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is(pg_temp.tables_read(), '1 1 1 1 1 1', 'An inspector who gets the role back reads the visit again');
select is(pg_temp.lists_read(), '1 1 1', 'An inspector who gets the role back finds the visit in every list again');

select * from finish();
rollback;
