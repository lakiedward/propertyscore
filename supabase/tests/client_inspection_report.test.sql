begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000001'::uuid as other_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  'd0000000-0000-4000-8000-000000000005/question/'::text as folder,
  (select q.id from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published' and q.key = 'struct-1') as question_id,
  (select count(*) from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published') as question_count;

update public.inspections
set status = 'in_progress',
  starts_at = now() - interval '40 days',
  ends_at = now() - interval '40 days' + interval '2 hours',
  started_at = now() - interval '40 days',
  access_mode = 'self',
  access_name = 'Ion Țurcanu',
  form_version_id = (select v.id from public.inspection_form_versions v where v.status = 'published'),
  consent_version_id = (select v.id from public.consent_versions v where v.status = 'published')
where id = (select id from fixture);

insert into storage.objects (bucket_id, name, metadata)
select 'inspection-media', fixture.id::text || file.name, '{"size": 1000}'
from fixture, (values
  ('/question/photo.webp'), ('/question/photo-thumb.webp'), ('/question/unregistered.webp'),
  ('/question/video.mp4'), ('/question/video-thumb.webp'), ('/signature/owner.png')
) as file (name);

insert into public.inspection_media (inspection_id, question_id, kind, path, mime_type, size_bytes)
select id, question_id, 'photo'::public.inspection_media_kind, folder || 'photo.webp', 'image/webp', 1000 from fixture
union all
select id, question_id, 'video', folder || 'video.mp4', 'video/mp4', 1000 from fixture;

insert into public.inspection_answers (inspection_id, question_id, answer, note)
select fixture.id, question.id,
  case when question.id = fixture.question_id then 'good' else 'not_applicable' end::public.inspection_answer,
  case when question.id = fixture.question_id then 'Notă de test' else '' end
from fixture
join public.inspection_form_questions as question
  on question.form_version_id = (select form_version_id from public.inspections where id = fixture.id);

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;
create function pg_temp.report() returns jsonb language sql as $$
  select public.my_inspection_report((select id from fixture));
$$;
create function pg_temp.files() returns text language sql as $$
  select coalesce(string_agg(split_part(name, '/', 3), ',' order by name), '')
  from public.readable_inspection_files((
    select array_agg(id::text || file.name) from fixture, (values
      ('/question/photo.webp'), ('/question/photo-thumb.webp'), ('/question/unregistered.webp'),
      ('/question/video.mp4'), ('/question/video-thumb.webp'), ('/signature/owner.png')
    ) as file (name)
  )) as name;
$$;
create function pg_temp.set_access(p_mode public.inspection_access_mode, p_name text) returns void language sql security definer as $$
  update public.inspections set access_mode = p_mode, access_name = p_name where id = (select id from fixture);
$$;
insert into public.inspection_consents (
  inspection_id, consent_version_id, language, signer_name, signature_path, sections_snapshot
)
select fixture.id, inspections.consent_version_id, 'ro', 'Ion Țurcanu', fixture.id::text || '/signature/owner.png',
  '[{"title": "Titlu", "body": "Text"}]'
from fixture join public.inspections on inspections.id = fixture.id;

set local role anon;
select throws_ok($$ select pg_temp.report() $$, '42501', null, 'A visitor has no report');
select throws_ok($$ select pg_temp.files() $$, '42501', null, 'A visitor reads no file');

set local role authenticated;
select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok(
  $$ select pg_temp.report() $$, 'P0001', 'inspection_not_found', 'The client has no report while the inspection is in progress'
);

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select public.submit_inspection((select id from fixture), 'Ion Țurcanu');

select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok(
  $$ select pg_temp.report() $$, 'P0001', 'inspection_not_found', 'The client has no report before the approval'
);
select is(pg_temp.files(), '', 'The client reads no file before the approval');

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select public.request_inspection_changes(
  (select id from fixture),
  (public.admin_inspection_review((select id from fixture)) ->> 'review_version')::integer,
  '[{"question_id": null, "body": "Observație internă"}]'
);

select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok(
  $$ select pg_temp.report() $$, 'P0001', 'inspection_not_found', 'The client is not told that changes were requested'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select public.withdraw_inspection_changes(
  (select id from fixture),
  (public.admin_inspection_review((select id from fixture)) ->> 'review_version')::integer
);
select public.approve_inspection(
  (select id from fixture),
  (public.admin_inspection_review((select id from fixture)) ->> 'review_version')::integer,
  true
);
select throws_ok(
  $$ select pg_temp.report() $$, 'P0001', 'inspection_not_found', 'The report function is only for the client, not for an admin'
);

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select throws_ok(
  $$ select pg_temp.report() $$, 'P0001', 'inspection_not_found', 'The report function is not for the inspector'
);

select pg_temp.sign_in((select other_id from fixture), 'user');
select throws_ok(
  $$ select pg_temp.report() $$, 'P0001', 'inspection_not_found', 'Another client has no access to the report'
);
select is(pg_temp.files(), '', 'Another client reads no file');

select pg_temp.sign_in((select ion_id from fixture), 'user');
select is((pg_temp.report() ->> 'score')::numeric, 10.0, 'The client reads the frozen score');
select is(pg_temp.report() -> 'property' ->> 'city_name', 'Timișoara', 'The report names the city');
select isnt(pg_temp.report() -> 'property' ->> 'address_text', null, 'The report has the address');
select isnt(pg_temp.report() ->> 'inspector_name', null, 'The report names the inspector');
select isnt(pg_temp.report() ->> 'visited_at', null, 'The report has the date of the visit');
select is(
  (select count(*) from jsonb_array_elements(pg_temp.report() -> 'categories') as category,
    jsonb_array_elements(category -> 'questions')),
  (select question_count from fixture),
  'Every question of the form version is in the report'
);
select results_eq(
  $$ select (category ->> 'score')::numeric, category ->> 'name_en' is not null
     from jsonb_array_elements(pg_temp.report() -> 'categories') as category where category ->> 'score' is not null $$,
  $$ values (10.0::numeric, true) $$, 'Only a category with applicable answers has a score'
);
select results_eq(
  $$ select question ->> 'answer', question ->> 'note' from jsonb_array_elements(pg_temp.report() -> 'categories') as category,
    jsonb_array_elements(category -> 'questions') as question
    where question ->> 'id' = (select question_id::text from fixture) $$,
  $$ values ('good', 'Notă de test') $$, 'The answer comes with the note of the inspector'
);
select results_eq(
  $$ select photo ->> 'path', photo ->> 'thumbnail_path' from jsonb_array_elements(pg_temp.report() -> 'categories') as category,
    jsonb_array_elements(category -> 'questions') as question, jsonb_array_elements(question -> 'photos') as photo $$,
  $$ select folder || 'photo.webp', folder || 'photo-thumb.webp' from fixture $$,
  'Only the photo is listed, with its thumbnail'
);
select ok(
  pg_temp.report()::text !~ '(video|signature|review|approved|Observație|phone|latitude|access_)',
  'No video, signature, review, approver, phone or signing position'
);
select is(
  pg_temp.files(), 'photo-thumb.webp,photo.webp', 'The client reads the registered photo and its thumbnail, nothing else'
);
select set_config('storage.operation', 'storage.object.sign_many', true);
select is_empty(
  $$ select name from storage.objects where bucket_id = 'inspection-media' $$,
  'After the approval the client still cannot sign a link of their own duration'
);
select set_config('storage.operation', '', true);
select throws_ok(
  $$ select private.can_read_report_photo((select folder || 'photo.webp' from fixture)) $$, '42501', null, 'The photo check cannot be called directly'
);
select results_eq(
  $$ select report ->> 'is_signed_by_client', report ->> 'signer_name', report -> 'sections' -> 0 ->> 'title'
     from (select pg_temp.report() -> 'consent' as report) as consent $$,
  $$ values ('true', 'Ion Țurcanu', 'Titlu') $$, 'The client reads the agreement they signed'
);

select pg_temp.set_access('other', 'Ion Țurcanu');
select results_eq(
  $$ select report ->> 'is_signed_by_client', report ->> 'signer_name', report ->> 'sections', report ->> 'signer_role',
     report ->> 'signed_at' is not null from (select pg_temp.report() -> 'consent' as report) as consent $$,
  $$ values ('false', null::text, null::text, 'owner', true) $$,
  'When somebody else gives access, only the date and the role of the signer are shown'
);
select pg_temp.set_access('self', 'Alt Nume');
select is(
  pg_temp.report() -> 'consent' ->> 'signer_name', null, 'A different name on the agreement is not shown'
);

select throws_ok(
  $$ select public.my_inspection_report('d0000000-0000-4000-8000-0000000000ff') $$,
  'P0001', 'inspection_not_found', 'An unknown inspection answers the same'
);

select * from finish();
rollback;
