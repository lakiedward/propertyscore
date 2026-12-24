begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  'b1000000-0000-4000-8000-000000000001'::uuid as tab_one,
  'b1000000-0000-4000-8000-000000000002'::uuid as tab_two,
  (select q.id from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published' and q.key = 'umez-3') as question_id;

update public.inspections
set status = 'in_progress', inspector_id = (select mihai_id from fixture),
  starts_at = now() - interval '2 hours', ends_at = now(), started_at = now() - interval '2 hours',
  form_version_id = (select v.id from public.inspection_form_versions v where v.status = 'published'),
  consent_version_id = (select v.id from public.consent_versions v where v.status = 'published')
where inspections.id = (select id from fixture);
delete from public.inspection_answers where inspection_id = (select id from fixture);

grant select on fixture to authenticated, anon;

create function pg_temp.save(
  p_answer public.inspection_answer, p_note text, p_base integer, p_tab uuid, p_sequence bigint
) returns integer language sql as $$
  select public.save_inspection_answer(id, question_id, p_answer, p_note, p_base, p_tab, p_sequence) from fixture;
$$;

create function pg_temp.stored() returns text language sql as $$
  select concat_ws(' ', coalesce(answer::text, '-'), note, version)
  from public.inspection_answers
  where inspection_id = (select id from fixture) and question_id = (select question_id from fixture);
$$;

create function pg_temp.age_answer() returns void language sql security definer as $$
  alter table public.inspection_answers disable trigger user;
  update public.inspection_answers set updated_at = now() - interval '1 hour'
  where inspection_id = (select id from fixture);
  alter table public.inspection_answers enable trigger user;
$$;

create function pg_temp.is_recent() returns boolean language sql as $$
  select updated_at = now() from public.inspection_answers
  where inspection_id = (select id from fixture) and question_id = (select question_id from fixture);
$$;

select ok(
  not has_function_privilege(
    'anon',
    'public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint, timestamptz)',
    'EXECUTE'
  ),
  'A visitor cannot save an answer'
);
select is(
  (select count(*)::int from pg_proc where proname = 'save_inspection_answer'), 1,
  'The earlier function is replaced, so a call without order is not ambiguous'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', (select mihai_id from fixture), 'role', 'authenticated', 'user_roles', json_build_array('inspector')
  )::text,
  true
);

select is(pg_temp.save('good', 'a', 0, (select tab_one from fixture), 2), 1, 'The first save creates version 1');
select throws_ok(
  $$ select pg_temp.save('problem', 'late', 0, (select tab_one from fixture), 1) $$,
  'P0001', 'answer_save_outdated', 'A save that arrives after a newer one of its tab is refused'
);
select is(pg_temp.stored(), 'good a 1', 'The newer answer stays');
select is(
  pg_temp.save('good', 'a', 0, (select tab_one from fixture), 2), 1, 'The same save received twice counts once'
);
select throws_ok(
  $$ select pg_temp.save('problem', 'a', 0, (select tab_one from fixture), 2) $$,
  'P0001', 'answer_save_outdated', 'A number cannot be used again for another value'
);
select is(
  pg_temp.save('acceptable', 'b', 0, (select tab_one from fixture), 3), 2,
  'A tab that did not learn that its save arrived can still change the answer'
);

select throws_ok(
  $$ select pg_temp.save('problem', 'c', 1, (select tab_two from fixture), 1) $$,
  'P0001', 'answer_changed_elsewhere', 'Another tab cannot replace an answer it has not read'
);
select is(pg_temp.stored(), 'acceptable b 2', 'The answer of the first tab stays');
select is(
  pg_temp.save('acceptable', 'b', 1, (select tab_two from fixture), 2), 2,
  'Another tab that sends what is already saved is not refused'
);
select is(
  pg_temp.save('problem', 'c', 2, (select tab_two from fixture), 3), 3, 'After reading it, the other tab can replace it'
);
select throws_ok(
  $$ select pg_temp.save('good', 'late', 2, (select tab_one from fixture), 9) $$,
  'P0001', 'answer_changed_elsewhere', 'A late save of the first tab does not replace the answer of the second'
);
select is(pg_temp.stored(), 'problem c 3', 'The answer of the second tab stays');

select pg_temp.age_answer();
select is(
  pg_temp.save('problem', 'c', 3, (select tab_one from fixture), 11), 4, 'A save with the same values takes the next version'
);
select ok(not pg_temp.is_recent(), 'It does not count as a change of the answer');
select throws_ok(
  $$ select pg_temp.save('good', 'late', 3, (select tab_one from fixture), 10) $$,
  'P0001', 'answer_save_outdated', 'It still stops an earlier save of the tab'
);
select throws_ok(
  $$ select pg_temp.save('good', 'late', 3, (select tab_two from fixture), 4) $$,
  'P0001', 'answer_changed_elsewhere', 'It still stops a save of another tab'
);

select is(
  pg_temp.save(null, 'only the note', 4, (select tab_one from fixture), 12), 5, 'A note can be saved without an answer'
);
select is(pg_temp.stored(), 'problem only the note 5', 'The saved answer is kept');
select ok(pg_temp.is_recent(), 'A changed note counts as a change');

select is(
  (select public.save_inspection_answer(id, question_id, 'good', 'old site') from fixture), 6,
  'The earlier site, without order, can still save'
);
select throws_ok(
  $$ select pg_temp.save('problem', 'late', 5, (select tab_one from fixture), 13) $$,
  'P0001', 'answer_changed_elsewhere', 'A tab does not replace a save of the earlier site it has not read'
);
select is(pg_temp.stored(), 'good old site 6', 'The answer of the earlier site stays');

select throws_ok(
  $$ select pg_temp.save('good', 'x', 6, null, 1) $$,
  'P0001', 'answer_order_invalid', 'The order needs all three values'
);
select throws_ok(
  $$ select pg_temp.save('good', 'x', null, (select tab_one from fixture), 14) $$,
  'P0001', 'answer_order_invalid', 'The version cannot be left out'
);
select throws_ok(
  $$ update public.inspection_answers set version = 1 $$,
  '42501', null, 'The version cannot be written directly'
);

select * from finish();

rollback;
