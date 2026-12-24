begin;

create extension if not exists pgtap with schema extensions;

select plan(32);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'a0000000-0000-4000-8000-000000000006'::uuid as elena_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as inspection_id,
  'af200000-0000-4000-8000-000000000001'::uuid as qa_admin_id;

insert into auth.users (id, email, raw_user_meta_data)
values ((select qa_admin_id from fixture), 'privacy-fixture-qa-admin@example.test', '{}');
update public.user_roles set role = 'admin' where user_id = (select qa_admin_id from fixture);
select private.set_test_account((select qa_admin_id from fixture), true);

update public.inspections
set status = 'completed',
  review_status = 'submitted',
  started_at = now() - interval '1 hour',
  submitted_at = now(),
  form_version_id = (select id from public.inspection_form_versions where status = 'published'),
  consent_version_id = (select id from public.consent_versions where status = 'published'),
  score = 6.5,
  category_scores = '[{"key":"structure","weight":20,"score":6.5}]',
  completion_confirmed_by = 'Ion Țurcanu'
where id = (select inspection_id from fixture);

insert into public.inspection_answers (inspection_id, question_id, answer, note)
select fixture.inspection_id, question.id, 'problem', 'Miros de mucegai în baie.'
from fixture, public.inspection_form_questions as question
where question.key = 'umez-3'
  and question.form_version_id = (select id from public.inspection_form_versions where status = 'published');

insert into public.inspection_events (inspection_id, kind, actor_id, details)
select inspection_id, 'submitted', mihai_id, '{"score": 6.5}' from fixture;

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

select results_eq(
  $$ select attname::text collate "C" from pg_attribute
     where attrelid = 'public.inspections'::regclass and attnum > 0 and not attisdropped
       and not has_column_privilege('authenticated', attrelid, attnum, 'SELECT')
     order by attname $$,
  $$ values ('approved_at'::text collate "C"), ('approved_by'), ('cancel_code'), ('category_scores'), ('changes_requested_at'), ('client_moved_at'),
       ('completion_confirmed_by'), ('resubmitted_at'), ('review_status'), ('review_version'), ('score'), ('updated_at') $$,
  'Signed-in accounts can select every inspection column except the result and the internal timestamps'
);

select ok(
  not has_table_privilege('authenticated', 'public.inspections', 'SELECT'),
  'A column added later stays hidden until it is granted'
);

select ok(
  not has_table_privilege('authenticated', 'public.inspection_events', 'SELECT')
    and not has_any_column_privilege('authenticated', 'public.inspection_events', 'SELECT'),
  'Signed-in accounts cannot select the inspection events'
);

set local role anon;

select throws_ok($$ select id from public.inspections $$, '42501', null, 'Visitors cannot read inspections');
select throws_ok($$ select id from public.inspection_events $$, '42501', null, 'Visitors cannot read the events');
select throws_ok(
  $$ select * from public.inspection_history((select inspection_id from fixture)) $$,
  '42501', null, 'Visitors cannot read the history'
);

set local role authenticated;
select pg_temp.sign_in((select ion_id from fixture), 'user');

select results_eq(
  $$ select status::text, submitted_at is not null from public.inspections where id = (select inspection_id from fixture) $$,
  $$ values ('completed'::text, true) $$,
  'The client still reads the state of their inspection'
);
select lives_ok(
  $$ select inspections.number, inspections.access_name, inspections.price, properties.address_text
     from public.inspections join public.properties on properties.id = inspections.property_id
     where inspections.id = (select inspection_id from fixture) $$,
  'The client still reads the booking confirmation'
);
select throws_ok(
  $$ select score from public.inspections where id = (select inspection_id from fixture) $$,
  '42501', null, 'The client cannot read the score'
);
select throws_ok(
  $$ select category_scores from public.inspections where id = (select inspection_id from fixture) $$,
  '42501', null, 'The client cannot read the category scores'
);
select throws_ok(
  $$ select completion_confirmed_by from public.inspections where id = (select inspection_id from fixture) $$,
  '42501', null, 'The client cannot read the name typed at submission'
);
select throws_ok(
  $$ select * from public.inspections where id = (select inspection_id from fixture) $$,
  '42501', null, 'The client cannot read the whole row'
);
select throws_ok(
  $$ select id from public.inspections where score > 6 $$,
  '42501', null, 'The client cannot find the score by filtering on it'
);
select throws_ok(
  $$ select id from public.inspections order by score $$,
  '42501', null, 'The client cannot sort by the score'
);
select throws_ok(
  $$ select details from public.inspection_events where inspection_id = (select inspection_id from fixture) $$,
  '42501', null, 'The client cannot read the events directly'
);
select is(
  (select count(*)::int from public.inspection_answers where inspection_id = (select inspection_id from fixture)),
  0, 'The client cannot read the answers and notes'
);
select is(
  (select count(*)::int from public.inspection_media where inspection_id = (select inspection_id from fixture)),
  0, 'The client cannot read the media'
);
select throws_ok(
  $$ select public.inspection_progress((select inspection_id from fixture)) $$,
  'P0001', 'inspection_not_found', 'The client cannot compute the score through the progress'
);
select is(
  (select count(*)::int from public.inspector_workspace((select inspection_id from fixture))),
  0, 'The client cannot read the score through the inspector workspace'
);
select is(
  (select count(*)::int from public.inspection_history((select inspection_id from fixture)) where kind = 'submitted'),
  1, 'The client still sees that the visit took place'
);
select is(
  (select count(*)::int from public.inspection_history((select inspection_id from fixture)) where details <> '{}'::jsonb),
  0, 'The client gets no event details'
);

select pg_temp.sign_in('a0000000-0000-4000-8000-000000000001', 'user');

select is(
  (select count(*)::int from public.inspections where id = (select inspection_id from fixture)),
  0, 'Another client does not see the inspection'
);
select is(
  (select count(*)::int from public.inspection_history((select inspection_id from fixture))),
  0, 'Another client gets no history'
);

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');

select is(
  (select score from public.inspector_workspace((select inspection_id from fixture))),
  6.5, 'The assigned inspector still reads the score in the workspace'
);
select is(
  (select count(*)::int from public.inspection_answers where inspection_id = (select inspection_id from fixture)),
  1, 'The assigned inspector still reads the answers'
);
select throws_ok(
  $$ select score from public.inspections $$,
  '42501', null, 'An inspector does not read the score from the table'
);

select pg_temp.sign_in((select elena_id from fixture), 'inspector');

select is(
  (select count(*)::int from public.inspector_workspace((select inspection_id from fixture))),
  0, 'Another inspector does not read the score'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');

select is(
  (select (details ->> 'score')::numeric from public.inspection_history((select inspection_id from fixture)) where kind = 'submitted'),
  6.5, 'An admin gets the event details'
);
select isnt(
  (public.inspection_progress((select inspection_id from fixture))) ->> 'score',
  null, 'An admin still computes the score'
);

select pg_temp.sign_in((select qa_admin_id from fixture), 'admin');

select is(
  (select count(*)::int from public.inspection_history((select inspection_id from fixture))),
  0, 'An admin of the other test group gets no history'
);
select is(
  (select count(*)::int from public.inspections where id = (select inspection_id from fixture)),
  0, 'An admin of the other test group does not see the inspection'
);
select throws_ok(
  $$ select public.inspection_progress((select inspection_id from fixture)) $$,
  'P0001', 'inspection_not_found', 'An admin of the other test group cannot compute the score'
);

select * from finish();
rollback;
