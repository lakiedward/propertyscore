begin;

create extension if not exists pgtap with schema extensions;

select plan(30);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  'b1000000-0000-4000-8000-000000000001'::uuid as tab_id,
  (select q.id from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published' and q.key = 'umez-3') as question_id;

create temporary table seen (request smallint primary key, requested_at timestamptz not null);
create temporary table before_refusal (state text not null);

update public.inspections
set status = 'in_progress', inspector_id = (select mihai_id from fixture),
  starts_at = now() - interval '2 hours', ends_at = now(), started_at = now() - interval '2 hours',
  form_version_id = (select v.id from public.inspection_form_versions v where v.status = 'published'),
  consent_version_id = (select v.id from public.consent_versions v where v.status = 'published')
where inspections.id = (select id from fixture);
delete from public.inspection_answers where inspection_id = (select id from fixture);

grant select on fixture to authenticated, anon;
grant select, insert, delete on seen, before_refusal to authenticated;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.version() returns integer language sql security definer as $$
  select review_version from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.state() returns text language sql security definer as $$
  select concat_ws(
    ' ',
    (select md5(inspections::text) from public.inspections where id = (select id from fixture)),
    (select md5(string_agg(answers::text, '' order by answers.id))
     from public.inspection_answers as answers where inspection_id = (select id from fixture)),
    (select count(*) from public.inspection_events where inspection_id = (select id from fixture))
  );
$$;

create function pg_temp.move_request_back() returns void language sql security definer as $$
  update public.inspections set changes_requested_at = changes_requested_at - interval '1 hour 0.000123 seconds'
  where id = (select id from fixture);
$$;

create function pg_temp.workspace_request() returns timestamptz language sql as $$
  select changes_requested_at from public.inspector_workspace((select id from fixture));
$$;

create function pg_temp.request(p_request integer) returns timestamptz language sql as $$
  select requested_at from seen where request = p_request;
$$;

create function pg_temp.save(p_note text, p_base integer, p_sequence bigint, p_requested_at timestamptz)
returns integer language sql as $$
  select public.save_inspection_answer(
    id, question_id, 'not_applicable', p_note, p_base, tab_id, p_sequence, p_requested_at
  ) from fixture;
$$;

create function pg_temp.resubmit(p_requested_at timestamptz) returns void language sql as $$
  select public.resubmit_inspection((select id from fixture), p_requested_at);
$$;

select is(
  (select count(*)::int from pg_proc where proname in ('save_inspection_answer', 'resubmit_inspection')), 2,
  'The earlier functions are replaced, so no call can reach them'
);
select ok(
  not has_function_privilege('anon', 'public.resubmit_inspection(uuid, timestamptz)', 'EXECUTE')
    and not has_function_privilege(
      'anon',
      'public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint, timestamptz)',
      'EXECUTE'
    ),
  'A visitor can neither answer nor resubmit'
);
select ok(
  not has_function_privilege(
    'authenticated', 'private.require_seen_review_request(public.inspections, timestamptz)', 'EXECUTE'
  ),
  'The check is internal'
);

set local role authenticated;
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');

select public.save_inspection_answer((select id from fixture), question.id, 'not_applicable')
from public.inspection_form_questions as question
where question.form_version_id = (select form_version_id from public.inspections where id = (select id from fixture));
select is(
  pg_temp.save('first visit', 1, 1, null), 2, 'Before the first submission an answer needs no request'
);
select public.submit_inspection((select id from fixture), 'Ion');

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select public.request_inspection_changes((select id from fixture), pg_temp.version(), '[{"body":"Refă nota."}]');
select pg_temp.move_request_back();

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
insert into seen values (1, pg_temp.workspace_request());
insert into before_refusal values (pg_temp.state());
select throws_ok(
  $$ select pg_temp.save('late', 2, 2, null) $$,
  'P0001', 'review_request_changed', 'An answer written before the request does not enter it'
);
select throws_ok(
  $$ select public.save_inspection_answer((select id from fixture), (select question_id from fixture), 'good', 'x') $$,
  'P0001', 'review_request_changed', 'A save without order and without the request is refused too'
);
select throws_ok(
  $$ select public.resubmit_inspection((select id from fixture)) $$,
  'P0001', 'review_request_changed', 'A call without the request cannot resubmit'
);
select throws_ok(
  $$ select pg_temp.resubmit(date_trunc('milliseconds', pg_temp.request(1))) $$,
  'P0001', 'review_request_changed', 'The request is compared to the microsecond'
);
select is(pg_temp.state(), (select state from before_refusal), 'The refusals change nothing');
select is(pg_temp.save('for request 1', 2, 3, pg_temp.request(1)), 3, 'An answer for the open request is saved');

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select public.withdraw_inspection_changes((select id from fixture), pg_temp.version());

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
delete from before_refusal;
insert into before_refusal values (pg_temp.state());
select throws_ok(
  $$ select pg_temp.resubmit(pg_temp.request(1)) $$,
  'P0001', 'inspection_changes_not_requested', 'A withdrawn request cannot be resubmitted'
);
select throws_ok(
  $$ select pg_temp.save('late', 3, 4, pg_temp.request(1)) $$,
  'P0001', 'inspection_not_in_progress', 'A withdrawn request takes no answer'
);
select is(pg_temp.state(), (select state from before_refusal), 'The refusals after a withdrawal change nothing');

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select public.request_inspection_changes((select id from fixture), pg_temp.version(), '[{"body":"Refă poza."}]');

select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
insert into seen values (2, pg_temp.workspace_request());
delete from before_refusal;
insert into before_refusal values (pg_temp.state());
select isnt(pg_temp.request(2), pg_temp.request(1), 'The page reads another value for the second request');
select throws_ok(
  $$ select pg_temp.resubmit(pg_temp.request(1)) $$,
  'P0001', 'review_request_changed', 'The second request is not resubmitted from a page showing the first'
);
select throws_ok(
  $$ select pg_temp.resubmit(null) $$,
  'P0001', 'review_request_changed', 'Nor by a page that names no request'
);
select throws_ok(
  $$ select pg_temp.save('late', 3, 5, pg_temp.request(1)) $$,
  'P0001', 'review_request_changed',
  'An answer written for the first request does not enter the second, although its version is current'
);
select throws_ok(
  $$ select pg_temp.save('for request 1', 3, 6, pg_temp.request(1)) $$,
  'P0001', 'review_request_changed', 'Not even with the values already saved'
);
select throws_ok(
  $$ select public.save_inspection_answer((select id from fixture), (select question_id from fixture), 'good', 'x') $$,
  'P0001', 'review_request_changed', 'A save that names no request is refused in the second request'
);
select is(pg_temp.state(), (select state from before_refusal), 'The refusals in the second request change nothing');

select is(pg_temp.save('for request 2', 3, 7, pg_temp.request(2)), 4, 'An answer for the second request is saved');
select throws_ok(
  $$ select pg_temp.save('late', 3, 6, pg_temp.request(2)) $$,
  'P0001', 'answer_save_outdated', 'The order of the saves is still checked'
);
select lives_ok($$ select pg_temp.resubmit(pg_temp.request(2)) $$, 'The second request is resubmitted once seen');
select throws_ok(
  $$ select pg_temp.resubmit(pg_temp.request(2)) $$,
  'P0001', 'inspection_changes_not_requested', 'It cannot be resubmitted twice'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select throws_ok(
  $$ select pg_temp.resubmit(pg_temp.request(2)) $$, '42501', 'forbidden', 'An admin cannot resubmit'
);
select is(
  (select public.admin_inspection_review((select id from fixture)) ->> 'review_status'), 'submitted',
  'The admin finds the inspection submitted again'
);

reset role;
select is(
  (select count(*)::int from public.inspection_events
   where inspection_id = (select id from fixture) and kind = 'resubmitted'), 1,
  'One resubmission is recorded'
);
select is(
  (select note from public.inspection_answers
   where inspection_id = (select id from fixture) and question_id = (select question_id from fixture)),
  'for request 2', 'The answer of the second request stays'
);
select is(
  (select changes_requested_at from public.inspections where id = (select id from fixture)),
  (select requested_at from seen where request = 2), 'The last request stays recorded'
);
select is(
  (select review_status::text from public.inspections where id = (select id from fixture)), 'submitted',
  'The review waits for the admin'
);

select * from finish();

rollback;
