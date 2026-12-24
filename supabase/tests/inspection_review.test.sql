begin;

create extension if not exists pgtap with schema extensions;

select plan(99);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'a0000000-0000-4000-8000-000000000006'::uuid as elena_id,
  'af300000-0000-4000-8000-000000000001'::uuid as qa_admin_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  'd0000000-0000-4000-8000-000000000001'::uuid as open_id,
  'd0000000-0000-4000-8000-000000000005/question/photo.webp'::text as photo,
  (select q.id from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published' and q.key = 'struct-1') as photo_question,
  (select q.id from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published' and q.key = 'umez-3') as plain_question;

insert into auth.users (id, email, raw_user_meta_data)
values ((select qa_admin_id from fixture), 'review-fixture-qa-admin@example.test', '{}');
update public.user_roles set role = 'admin' where user_id = (select qa_admin_id from fixture);
select private.set_test_account((select qa_admin_id from fixture), true);

update public.inspections
set status = 'in_progress',
  starts_at = now() - interval '40 days',
  ends_at = now() - interval '40 days' + interval '2 hours',
  started_at = now() - interval '40 days',
  form_version_id = (select v.id from public.inspection_form_versions v where v.status = 'published'),
  consent_version_id = (select v.id from public.consent_versions v where v.status = 'published')
where inspections.id = (select id from fixture);

insert into storage.objects (bucket_id, name, metadata)
values
  ('inspection-media', (select photo from fixture), '{"mimetype": "image/webp", "size": 1000}'),
  ('inspection-media', (select id from fixture)::text || '/signature/owner.png', '{"mimetype": "image/png", "size": 1000}'),
  ('inspection-media', (select open_id from fixture)::text || '/signature/owner.png', '{"mimetype": "image/png", "size": 1000}');

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.review() returns jsonb language sql as $$
  select public.admin_inspection_review((select id from fixture));
$$;

create function pg_temp.version() returns integer language sql security definer as $$
  select review_version from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.request() returns timestamptz language sql security definer as $$
  select changes_requested_at from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.backdate_work() returns void language sql security definer as $$
  alter table public.inspection_answers disable trigger user;
  update public.inspection_answers set updated_at = now() - interval '2 hours';
  update public.inspection_media set created_at = now() - interval '2 hours';
  alter table public.inspection_answers enable trigger user;
  update public.inspections set changes_requested_at = now() - interval '1 hour'
  where id = (select id from fixture) and changes_requested_at is not null;
$$;

select ok(
  not has_column_privilege('authenticated', 'public.inspections', 'review_status', 'SELECT')
    and not has_column_privilege('authenticated', 'public.inspections', 'review_version', 'SELECT')
    and not has_column_privilege('authenticated', 'public.inspections', 'resubmitted_at', 'SELECT')
    and not has_column_privilege('authenticated', 'public.inspections', 'changes_requested_at', 'SELECT')
    and not has_column_privilege('authenticated', 'public.inspections', 'approved_at', 'SELECT')
    and not has_column_privilege('authenticated', 'public.inspections', 'approved_by', 'SELECT'),
  'The review columns cannot be read from the table'
);
select ok(
  not has_table_privilege('authenticated', 'public.inspection_review_notes', 'INSERT, UPDATE, DELETE')
    and not has_table_privilege('anon', 'public.inspection_review_notes', 'SELECT'),
  'Review notes are written only by the functions and hidden from visitors'
);
select throws_ok(
  $$ update public.inspections set status = 'completed', submitted_at = now() where id = (select id from fixture) $$,
  '23514', null, 'A completed inspection always has a review state'
);
select throws_ok(
  $$ update public.inspections set review_status = 'approved', approved_at = now() where id = (select id from fixture) $$,
  '23514', null, 'An approved review always has a ready report'
);
select throws_ok(
  $$ update public.inspections set status = 'book_ready' where id = (select id from fixture) $$,
  '23514', null, 'A ready report always has an approved review'
);

set local role anon;
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), 1, true) $$,
  '42501', null, 'A visitor cannot approve'
);
select throws_ok($$ select * from public.inspector_history() $$, '42501', null, 'A visitor has no history');

set local role authenticated;
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');

select public.add_inspection_media((select id from fixture), (select photo_question from fixture), 'photo',
  (select photo from fixture), 'image/webp', 1000);
select public.save_inspection_answer((select id from fixture), question.id, 'not_applicable')
from public.inspection_form_questions as question
where question.form_version_id = (select form_version_id from public.inspections where id = (select id from fixture));
select public.save_inspection_answer((select id from fixture), (select photo_question from fixture), 'good');

select throws_ok(
  $$ select public.resubmit_inspection((select id from fixture)) $$,
  'P0001', 'inspection_changes_not_requested', 'An inspection in progress cannot be resubmitted'
);
select is((select count(*)::int from public.inspector_history()), 0, 'An inspection in progress is not in the history');

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select throws_ok(
  $$ select pg_temp.review() $$, 'P0001', 'inspection_not_found', 'An inspection in progress has no review'
);
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), 0, true) $$,
  'P0001', 'inspection_review_changed', 'An inspection in progress cannot be approved'
);

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select lives_ok(
  $$ select public.submit_inspection((select id from fixture), 'Ion Țurcanu') $$, 'The inspector submits the inspection'
);
select results_eq(
  $$ select status::text, review_status::text, score from public.inspector_workspace((select id from fixture)) $$,
  $$ values ('completed'::text, 'submitted'::text, 10.0::numeric) $$, 'The workspace shows the submitted review'
);
select results_eq(
  $$ select status::text, review_status::text, city_name, submitted_at is not null, total_count from public.inspector_history() $$,
  $$ values ('completed'::text, 'submitted'::text, 'Timișoara'::text, true, 1::bigint) $$, 'The history lists it'
);
select throws_ok(
  $$ select public.save_inspection_answer((select id from fixture), (select plain_question from fixture), 'good') $$,
  'P0001', 'inspection_not_in_progress', 'Answers are closed while the review is open'
);
select throws_ok(
  $$ select public.remove_inspection_media((select id from public.inspection_media where path = (select photo from fixture))) $$,
  'P0001', 'inspection_not_in_progress', 'Files are closed while the review is open'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id from fixture)::text || '/question/late.webp') $$,
  '42501', null, 'Uploads are closed while the review is open'
);
select is(
  (select count(*)::int from public.readable_inspection_files(array[(select id from fixture)::text || '/signature/owner.png'])),
  0, 'The inspector no longer reads the signature after the start'
);
select is(
  (select count(*)::int from public.readable_inspection_files(array[(select open_id from fixture)::text || '/signature/owner.png'])),
  1, 'The inspector reads the signature before the start'
);
select is(
  (select count(*)::int from public.readable_inspection_files(array[(select photo from fixture)])),
  1, 'The inspector still reads the photos'
);
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), 1, true) $$, '42501', 'forbidden', 'An inspector cannot approve'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1, '[{"body":"x"}]') $$,
  '42501', 'forbidden', 'An inspector cannot request changes'
);
select throws_ok(
  $$ select public.withdraw_inspection_changes((select id from fixture), 1) $$,
  '42501', 'forbidden', 'An inspector cannot withdraw a request'
);
select throws_ok(
  $$ select * from public.admin_inspection_reviews('submitted') $$, '42501', 'forbidden', 'An inspector cannot list the reviews'
);
select throws_ok($$ select pg_temp.review() $$, '42501', 'forbidden', 'An inspector cannot open the review page');
select throws_ok(
  $$ select * from public.admin_inspection_review_counts() $$, '42501', 'forbidden', 'An inspector cannot count the reviews'
);

select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), 1, true) $$, '42501', 'forbidden', 'The client cannot approve'
);
select throws_ok($$ select pg_temp.review() $$, '42501', 'forbidden', 'The client cannot open the review page');
select throws_ok(
  $$ select public.resubmit_inspection((select id from fixture)) $$, '42501', 'forbidden', 'The client cannot resubmit'
);

select pg_temp.sign_in((select qa_admin_id from fixture), 'admin');
select is(
  (select count(*)::int from public.admin_inspection_reviews('submitted')), 0, 'A test admin does not list real inspections'
);
select is(
  (select submitted from public.admin_inspection_review_counts()), 0, 'A test admin does not count real inspections'
);
select throws_ok(
  $$ select pg_temp.review() $$, 'P0001', 'inspection_not_found', 'A test admin cannot open a real inspection'
);
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), 1, true) $$,
  '42501', 'forbidden', 'A test admin cannot approve a real inspection'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1, '[{"body":"x"}]') $$,
  '42501', 'forbidden', 'A test admin cannot send back a real inspection'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select results_eq(
  $$ select number, review_status::text, is_inspector_active, score, problem_count, not_applicable_count,
       waiting_since = submitted_at, resubmitted_at, total_count
     from public.admin_inspection_reviews('submitted') $$,
  $$ select number, 'submitted', true, 10.0::numeric, 0, 43, true, null::timestamptz, 1::bigint
     from public.inspections where id = (select id from fixture) $$,
  'The review list shows the submitted inspection with its figures'
);
select is((select count(*)::int from public.admin_inspection_reviews('not_submitted')), 0, 'Unsubmitted inspections are never listed');
select results_eq(
  $$ select submitted, changes_requested, approved from public.admin_inspection_review_counts() $$,
  $$ values (1, 0, 0) $$, 'The tabs are counted'
);
select is(pg_temp.review() ->> 'completion_confirmed_by', 'Ion Țurcanu', 'The review page has the name typed at submission');
select is(pg_temp.review() -> 'changed_question_ids', '[]'::jsonb, 'Nothing is marked as changed before a request');
select is(pg_temp.review() -> 'missing', '[]'::jsonb, 'Nothing is missing');

select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1, '[]') $$,
  'P0001', 'review_notes_invalid', 'A request needs a note'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1, null) $$,
  'P0001', 'review_notes_invalid', 'A request without notes is refused'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1, '[{"body":"  "}]') $$,
  'P0001', 'review_notes_invalid', 'A blank note is refused'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1, jsonb_build_array(jsonb_build_object('body', repeat('a', 1001)))) $$,
  'P0001', 'review_notes_invalid', 'A note over 1,000 characters is refused'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1,
       '[{"question_id":"00000000-0000-4000-8000-000000000000","body":"x"}]') $$,
  'P0001', 'question_not_in_form', 'A note must belong to a question of the form'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 0, '[{"body":"x"}]') $$,
  'P0001', 'inspection_review_changed', 'A decision taken on an older version is refused'
);
select throws_ok(
  $$ select public.withdraw_inspection_changes((select id from fixture), 1) $$,
  'P0001', 'inspection_review_changed', 'There is no request to withdraw yet'
);
select lives_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1, jsonb_build_array(
       jsonb_build_object('body', ' Refă poza. ', 'question_id', (select photo_question from fixture)),
       jsonb_build_object('body', 'Verifică din nou.'))) $$,
  'An admin sends the inspection back with two notes'
);
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), pg_temp.version(), true) $$,
  'P0001', 'inspection_review_changed', 'An inspection sent back cannot be approved'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), 1, '[{"body":"x"}]') $$,
  'P0001', 'inspection_review_changed', 'A second admin with the old page cannot send it back again'
);
select results_eq(
  $$ select round::int, body, question_id from public.inspection_review_notes order by question_id nulls first $$,
  $$ select 1, 'Verifică din nou.', null::uuid union all select 1, 'Refă poza.', photo_question from fixture $$,
  'The notes share the first round and are trimmed'
);
select is((select count(*)::int from public.admin_inspection_reviews('changes_requested')), 1, 'It moves to the inspector tab');

reset role;
select pg_temp.backdate_work();
set local role authenticated;

select pg_temp.sign_in((select ion_id from fixture), 'user');
select is((select count(*)::int from public.inspection_review_notes), 0, 'The client cannot read the notes');
select is(
  (select status::text from public.my_inspections() where id = (select id from fixture)),
  'completed', 'The client sees no difference while changes are requested'
);
select is(
  (select count(*)::int from public.inspection_history((select id from fixture))
   where kind in ('changes_requested', 'changes_withdrawn', 'resubmitted', 'approved')),
  0, 'The client does not see the review events'
);

select pg_temp.sign_in((select elena_id from fixture), 'inspector');
select is((select count(*)::int from public.inspection_review_notes), 0, 'Another inspector cannot read the notes');
select throws_ok(
  $$ select public.save_inspection_answer((select id from fixture), (select plain_question from fixture), 'good') $$,
  'P0001', 'inspection_not_found', 'Another inspector cannot answer'
);
select throws_ok(
  $$ select public.resubmit_inspection((select id from fixture)) $$,
  'P0001', 'inspection_not_found', 'Another inspector cannot resubmit'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id from fixture)::text || '/question/other.webp') $$,
  '42501', null, 'Another inspector cannot upload'
);
select is((select count(*)::int from public.inspector_history()), 0, 'Another inspector does not see it in their history');

select pg_temp.sign_in((select qa_admin_id from fixture), 'admin');
select is((select count(*)::int from public.inspection_review_notes), 0, 'A test admin cannot read the notes');
select throws_ok(
  $$ select public.withdraw_inspection_changes((select id from fixture), pg_temp.version()) $$,
  '42501', 'forbidden', 'A test admin cannot withdraw a real request'
);

select pg_temp.sign_in((select mihai_id from fixture), 'user');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id from fixture)::text || '/question/former.webp') $$,
  '42501', null, 'A former inspector cannot upload'
);
select is((select count(*)::int from public.inspection_review_notes), 0, 'A former inspector cannot read the notes');

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select is((select count(*)::int from public.inspection_review_notes), 2, 'The assigned inspector reads the notes');
select results_eq(
  $$ select review_status::text, changes_requested_at is not null
     from public.inspector_agenda(now(), now() + interval '7 days') where id = (select id from fixture) $$,
  $$ values ('changes_requested'::text, true) $$, 'The agenda returns it whatever the day of the visit'
);
select lives_ok(
  $$ select public.save_inspection_answer((select id from fixture), (select plain_question from fixture), 'not_applicable',
       p_changes_requested_at => pg_temp.request()) $$,
  'Saving the same answer again is accepted'
);
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select is(pg_temp.review() -> 'changed_question_ids', '[]'::jsonb, 'The same answer does not count as a change');

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id from fixture)::text || '/question/new.webp') $$,
  'The inspector uploads while changes are requested'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id from fixture)::text || '/signature/new.png') $$,
  '42501', null, 'The signature stays closed'
);
select lives_ok(
  $$ select public.remove_inspection_media((select id from public.inspection_media where path = (select photo from fixture))) $$,
  'The inspector removes a photo while changes are requested'
);
select set_config('storage.allow_delete_query', 'true', true);
select set_config('storage.operation', 'storage.object.delete_many', true);
delete from storage.objects where name = (select photo from fixture);
select set_config('storage.operation', '', true);
select is(
  (select count(*)::int from public.readable_inspection_files(array[(select photo from fixture)])), 0,
  'The removed file can be deleted from storage'
);
select throws_ok(
  $$ select public.resubmit_inspection((select id from fixture), pg_temp.request()) $$,
  'P0001', 'inspection_incomplete', 'It cannot be resubmitted with a required photo missing'
);
select throws_ok(
  $$ select public.submit_inspection((select id from fixture), 'Ion') $$,
  'P0001', 'inspection_not_in_progress', 'It cannot be submitted a first time again'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select is(
  pg_temp.review() -> 'changed_question_ids',
  (select jsonb_build_array(photo_question) from fixture), 'A removed photo marks its question as changed'
);
select is(
  pg_temp.review() -> 'missing',
  (select jsonb_build_array(jsonb_build_object('question_id', photo_question, 'missing', 'photo')) from fixture),
  'The review page names what is missing'
);
select lives_ok(
  $$ select public.withdraw_inspection_changes((select id from fixture), pg_temp.version()) $$, 'An admin withdraws the request'
);
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), pg_temp.version(), true) $$,
  'P0001', 'inspection_incomplete', 'An incomplete inspection cannot be approved after a withdrawal'
);
select lives_ok(
  $$ select public.request_inspection_changes((select id from fixture), pg_temp.version(), '[{"body":"Adaugă poza."}]') $$,
  'It can be sent back again'
);
select is(
  (select max(round)::int from public.inspection_review_notes), 2, 'The second request opens the second round'
);

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select lives_ok(
  $$ select public.add_inspection_media((select id from fixture), (select photo_question from fixture), 'photo',
       (select id from fixture)::text || '/question/new.webp', 'image/webp', 1000) $$,
  'The inspector registers the new photo'
);
select public.save_inspection_answer((select id from fixture), (select photo_question from fixture), 'problem',
  p_changes_requested_at => pg_temp.request());
select lives_ok(
  $$ select public.resubmit_inspection((select id from fixture), pg_temp.request()) $$, 'The inspector resubmits'
);
select throws_ok(
  $$ select public.resubmit_inspection((select id from fixture)) $$,
  'P0001', 'inspection_changes_not_requested', 'It cannot be resubmitted twice'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select results_eq(
  $$ select score < 10, problem_count, resubmitted_at is not null, submitted_at is not null
     from public.admin_inspection_reviews('submitted') $$,
  $$ values (true, 1, true, true) $$, 'The score is computed again and the first submission is kept'
);
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), pg_temp.version(), false) $$,
  'P0001', 'content_check_required', 'The content must be checked before approving'
);
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), 1, true) $$,
  'P0001', 'inspection_review_changed', 'An approval of an older version is refused'
);

reset role;
update public.inspector_profiles set is_active = false where user_id = (select mihai_id from fixture);
set local role authenticated;
select is((pg_temp.review() ->> 'is_inspector_active')::boolean, false, 'The review page says the inspector is not active');
select is(
  pg_temp.review() ->> 'inspector_phone', '+40744210330',
  'The review page gives the phone of the inspector'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), pg_temp.version(), '[{"body":"x"}]') $$,
  'P0001', 'inspector_not_active', 'Nothing can be asked from an inactive inspector'
);
select lives_ok(
  $$ select public.approve_inspection((select id from fixture), pg_temp.version(), true) $$, 'An admin approves the inspection'
);
select results_eq(
  $$ select status::text, review_status::text, waiting_since = approved_at from public.admin_inspection_reviews('approved') $$,
  $$ values ('book_ready'::text, 'approved'::text, true) $$, 'It moves to the approved tab'
);
select is(
  (select array_agg(kind::text order by kind) from public.inspection_history((select id from fixture))
   where kind in ('submitted', 'changes_requested', 'changes_withdrawn', 'resubmitted', 'approved')),
  array['submitted', 'changes_requested', 'changes_requested', 'changes_withdrawn', 'resubmitted', 'approved'],
  'Every decision is recorded'
);
reset role;
update public.inspector_profiles set is_active = true where user_id = (select mihai_id from fixture);
set local role authenticated;
select throws_ok(
  $$ select public.approve_inspection((select id from fixture), pg_temp.version(), true) $$,
  'P0001', 'inspection_review_changed', 'It cannot be approved twice'
);
select throws_ok(
  $$ select public.request_inspection_changes((select id from fixture), pg_temp.version(), '[{"body":"x"}]') $$,
  'P0001', 'inspection_review_changed', 'An approved inspection cannot be sent back'
);

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select throws_ok(
  $$ select public.save_inspection_answer((select id from fixture), (select plain_question from fixture), 'good') $$,
  'P0001', 'inspection_not_in_progress', 'An approved inspection no longer changes'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id from fixture)::text || '/question/after.webp') $$,
  '42501', null, 'No file is added after the approval'
);

select pg_temp.sign_in((select ion_id from fixture), 'user');
select is(
  (select status::text from public.my_inspections() where id = (select id from fixture)),
  'book_ready', 'The client sees that the report is ready'
);
select throws_ok(
  $$ select score from public.inspections $$, '42501', null, 'The score still cannot be read from the table'
);
select is(
  (select count(*)::int from public.inspection_history((select id from fixture)) where kind = 'approved'),
  0, 'The client does not see who approved it'
);

select * from finish();
rollback;
