create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(11);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'dace0000-0000-4000-8000-000000000001'::uuid as id,
  (select q.id from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published' and q.key = 'umez-3') as question_id;

create temporary table seen (requested_at timestamptz not null);
create temporary table connections (name text primary key, pid integer not null);

create function pg_temp.connect(p_name text, p_user_id uuid, p_role text) returns void language plpgsql as $$
begin
  perform extensions.dblink_connect(
    p_name,
    format('host=%s port=%s dbname=%s user=postgres password=postgres',
      host(inet_server_addr()), inet_server_port(), current_database())
  );
  perform extensions.dblink_exec(p_name, 'set statement_timeout = ''20s''');
  perform value from extensions.dblink(p_name, format(
    'select set_config(''request.jwt.claims'', %L, false)',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))
  )) as result(value text);
  perform extensions.dblink_exec(p_name, 'set role authenticated');
end;
$$;

create function pg_temp.waits_for(p_waiting text, p_holding text) returns boolean language plpgsql as $$
declare
  waiting_pid integer := (select pid from connections where name = p_waiting);
  holding_pid integer := (select pid from connections where name = p_holding);
begin
  for attempt in 1..200 loop
    if holding_pid = any (pg_blocking_pids(waiting_pid)) then
      return true;
    end if;
    perform pg_sleep(0.05);
  end loop;
  return false;
end;
$$;

create function pg_temp.outcome(p_name text) returns text language plpgsql as $$
declare
  message text;
begin
  perform value from extensions.dblink_get_result(p_name, false) as result(value text);
  message := extensions.dblink_error_message(p_name);
  perform value from extensions.dblink_get_result(p_name, false) as result(value text);
  return case when message = 'OK' then 'accepted' else (regexp_match(message, '[a-z]+(?:_[a-z]+)+'))[1] end;
end;
$$;

create function pg_temp.requested_at() returns timestamptz language sql as $$
  select changes_requested_at from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.version() returns integer language sql as $$
  select review_version from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.admin_replaces_request() returns void language plpgsql as $$
declare
  target_id uuid := (select id from fixture);
  current_version integer := pg_temp.version();
begin
  perform value from extensions.dblink('admin', format(
    'select public.withdraw_inspection_changes(%L, %s)::text', target_id, current_version
  )) as result(value text);
  perform value from extensions.dblink('admin', format(
    'select public.request_inspection_changes(%L, %s, ''[{"body":"Refă poza."}]'')::text', target_id, current_version + 1
  )) as result(value text);
end;
$$;

create function pg_temp.resubmission() returns text language sql as $$
  select format('select public.resubmit_inspection(%L, %L)::text', fixture.id, seen.requested_at) from fixture, seen;
$$;

create function pg_temp.answer() returns text language sql as $$
  select format(
    'select public.save_inspection_answer(%L, %L, ''good'', ''late'', 1, %L, 1, %L)::text',
    fixture.id, fixture.question_id, 'b1000000-0000-4000-8000-000000000001', seen.requested_at
  ) from fixture, seen;
$$;

create function pg_temp.saved_note() returns text language sql as $$
  select concat_ws(' ', answers.note, answers.version)
  from public.inspection_answers as answers, fixture
  where answers.inspection_id = fixture.id and answers.question_id = fixture.question_id;
$$;

delete from public.inspections where id = (select id from fixture);
insert into public.inspections
select (jsonb_populate_record(
  inspections,
  jsonb_build_object(
    'id', fixture.id,
    'number', (select max(number) + 100000 from public.inspections),
    'status', 'completed',
    'inspector_id', fixture.mihai_id,
    'starts_at', now() - interval '400 days',
    'ends_at', now() - interval '400 days' + interval '2 hours',
    'started_at', now() - interval '400 days',
    'submitted_at', now() - interval '399 days',
    'review_status', 'changes_requested',
    'review_version', 2,
    'changes_requested_at', now() - interval '1 day',
    'form_version_id', (select id from public.inspection_form_versions where status = 'published'),
    'consent_version_id', (select id from public.consent_versions where status = 'published')
  )
)).*
from public.inspections, fixture
where inspections.id = 'd0000000-0000-4000-8000-000000000005';
insert into public.inspection_answers (inspection_id, question_id, answer, answered_by)
select fixture.id, question.id, 'not_applicable', fixture.mihai_id
from fixture, public.inspection_form_questions as question
where question.form_version_id = (select id from public.inspection_form_versions where status = 'published');


select pg_temp.connect('admin', admin_id, 'admin') from fixture;
select pg_temp.connect('inspector', mihai_id, 'inspector') from fixture;
insert into connections
select name, pid
from (values ('admin'), ('inspector')) as open_connections (name)
cross join lateral extensions.dblink(name, 'select pg_backend_pid()') as result(pid integer);

insert into seen values (pg_temp.requested_at());
select extensions.dblink_exec('admin', 'begin');
select pg_temp.admin_replaces_request();
select extensions.dblink_send_query('inspector', pg_temp.resubmission());
select ok(pg_temp.waits_for('inspector', 'admin'), 'A resubmission waits for the admin who replaces the request');
select extensions.dblink_exec('admin', 'commit');
select is(
  pg_temp.outcome('inspector'), 'review_request_changed', 'Then it is refused, because another request is open'
);
select isnt(pg_temp.requested_at(), (select requested_at from seen), 'The new request is the open one');
select is(
  (select concat_ws(' ', review_status, review_version, resubmitted_at) from public.inspections
   where id = (select id from fixture)),
  'changes_requested 4', 'The inspection stays with the inspector'
);

update seen set requested_at = pg_temp.requested_at();
select extensions.dblink_exec('admin', 'begin');
select pg_temp.admin_replaces_request();
select extensions.dblink_send_query('inspector', pg_temp.answer());
select ok(pg_temp.waits_for('inspector', 'admin'), 'A save waits for the admin who replaces the request');
select extensions.dblink_exec('admin', 'commit');
select is(pg_temp.outcome('inspector'), 'review_request_changed', 'Then the answer does not enter the new request');
select is(pg_temp.saved_note(), ' 1', 'The saved answer stays as it was');

update seen set requested_at = pg_temp.requested_at();
select extensions.dblink_exec('inspector', 'begin');
select value from extensions.dblink('inspector', pg_temp.resubmission()) as result(value text);
select extensions.dblink_send_query('admin', format(
  'select public.withdraw_inspection_changes(%L, %s)::text', id, pg_temp.version()
)) from fixture;
select ok(pg_temp.waits_for('admin', 'inspector'), 'A withdrawal waits for the inspector who resubmits');
select extensions.dblink_exec('inspector', 'commit');
select is(
  pg_temp.outcome('admin'), 'inspection_review_changed', 'Then the withdrawal is refused, because it was resubmitted'
);
select is(
  (select concat_ws(' ', review_status, review_version) from public.inspections where id = (select id from fixture)),
  'submitted 7', 'The resubmission stays'
);

select extensions.dblink_disconnect(name) from connections;
delete from public.inspections where id = (select id from fixture);
select is(
  (select count(*)::int from public.inspections where id = (select id from fixture)), 0, 'The test inspection is removed'
);
drop extension dblink;

select * from finish();
