begin;

create extension if not exists pgtap with schema extensions;

select plan(36);

insert into auth.users (id, email)
values
  ('af120000-0000-4000-8000-000000000001', 'p12-client@example.test'),
  ('af120000-0000-4000-8000-000000000002', 'p12-admin@example.test'),
  ('af120000-0000-4000-8000-000000000003', 'p12-qa-client@example.test'),
  ('af120000-0000-4000-8000-000000000004', 'p12-qa-admin@example.test');

update public.user_roles set role = 'admin'
where user_id in ('af120000-0000-4000-8000-000000000002', 'af120000-0000-4000-8000-000000000004');

select private.set_test_account('af120000-0000-4000-8000-000000000003', true);
select private.set_test_account('af120000-0000-4000-8000-000000000004', true);

select id as sibiu_id from public.cities where slug = 'sibiu' \gset
select id as scoring_version_id from public.scoring_versions where kind = 'online' and is_active \gset

insert into public.score_snapshots (scoring_version_id, period, status, finished_at)
values (:'scoring_version_id', '2026-11-01', 'superseded', now())
returning id as snapshot_id \gset

insert into public.online_reports (
  id, owner_id, status, error_code, last_error_at, city_id, location, address_text, created_at, updated_at,
  claim_expires_at, generation_claim_id, retry_after, generation_attempts, snapshot_id,
  scoring_version_id, generated_at
)
select
  ('af120000-0000-4000-8000-0000000000' || suffix)::uuid,
  case when suffix = '18' then 'af120000-0000-4000-8000-000000000003'::uuid
    else 'af120000-0000-4000-8000-000000000001'::uuid end,
  state::public.online_report_status,
  case when state = 'failed' then 'report_pdf_failed' end,
  case when suffix = '12' then now() - interval '40 days' end,
  :'sibiu_id', 'SRID=4326;POINT(24.1520 45.7983)'::extensions.geography, 'P12 Strada ' || suffix,
  now() - interval '2 days', updated, lease_end,
  case when lease_end is not null then gen_random_uuid() end, scheduled_retry,
  case when state = 'failed' then 3 else 1 end,
  case when state = 'ready' then :'snapshot_id'::uuid end,
  case when state = 'ready' then :'scoring_version_id'::uuid end,
  case when state = 'ready' then now() end
from (values
  ('11', 'failed', now(), null::timestamptz, null::timestamptz),
  ('12', 'failed', now(), null, null),
  ('13', 'generating', now() - interval '31 minutes', now() - interval '1 minute', null),
  ('14', 'queued', now() - interval '31 minutes', null, now() + interval '2 minutes'),
  ('15', 'queued', now(), null, null),
  ('16', 'generating', now() - interval '31 minutes', now() + interval '10 minutes', null),
  ('17', 'ready', now(), null, null),
  ('18', 'failed', now(), null, null),
  ('19', 'queued', now() - interval '31 minutes', null, null)
) as fixtures(suffix, state, updated, lease_end, scheduled_retry);

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select public.admin_list_online_reports() $$, '42501', null, 'Anonymous listing is denied');

set local role authenticated;
set local request.jwt.claims = '{"sub":"af120000-0000-4000-8000-000000000001","role":"authenticated","user_roles":["user"]}';

select is((select count(*) from public.online_reports), 8::bigint, 'The client still sees their own reports only');
select throws_ok($$ select public.admin_list_online_reports() $$, '42501', 'forbidden', 'A client cannot list administrative reports');
select throws_ok($$ select public.admin_online_report_counts() $$, '42501', 'forbidden', 'A client cannot read administrative counts');
select throws_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000011') $$,
  '42501', 'forbidden', 'The owner cannot use the administrative retry on their own report'
);

set local request.jwt.claims = '{"sub":"af120000-0000-4000-8000-000000000002","role":"authenticated","user_roles":["admin"]}';

select is((select count(*) from public.online_reports), 8::bigint, 'The live admin can read other live owners');
select is_empty(
  $$ select id from public.online_reports where id = 'af120000-0000-4000-8000-000000000018' $$,
  'The live admin cannot read a QA report directly'
);
select results_eq(
  $$ select right(id::text, 2), is_stuck, is_retrying from public.admin_list_online_reports() $$,
  $$ values ('19', true, false), ('14', false, true), ('13', true, false), ('12', false, false), ('11', false, false) $$,
  'The default list includes all failures, both stuck states and scheduled retry'
);
select results_eq(
  $$ select * from public.admin_online_report_counts() $$,
  $$ values (3::bigint, 3::bigint, 2::bigint, 2::bigint, 1::bigint) $$,
  'The badge excludes the old failure and the scheduled retry'
);
select is(
  (select count(*) from public.admin_list_online_reports('all', 'p12-client@')), 8::bigint,
  'Search matches the owner email'
);
select is(
  (select count(*) from public.admin_list_online_reports('all', 'STRADA 17')), 1::bigint,
  'Search matches the report address case-insensitively'
);
select is(
  (select id from public.admin_list_online_reports('all', '#' || (select number from public.online_reports
    where id = 'af120000-0000-4000-8000-000000000017')::text)),
  'af120000-0000-4000-8000-000000000017'::uuid, 'Search accepts the displayed report number'
);
select results_eq(
  $$ select right(id::text, 2) from public.admin_list_online_reports(
    p_status => 'all', p_before => now() - interval '2 days',
    p_before_id => 'af120000-0000-4000-8000-000000000017', p_limit => 2) $$,
  $$ values ('16'), ('15') $$,
  'The cursor and limit work when timestamps tie'
);
select throws_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000018') $$,
  '42501', 'forbidden', 'The live admin cannot restart a QA report'
);
select throws_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000017') $$,
  'P0001', 'report_not_retryable', 'A ready report cannot be restarted'
);
select throws_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000015') $$,
  'P0001', 'report_not_retryable', 'A normally queued report cannot be restarted'
);
select throws_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000016') $$,
  'P0001', 'report_not_retryable', 'An active worker keeps its lease'
);
select throws_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000014') $$,
  'P0001', 'report_not_retryable', 'A scheduled automatic retry is not restarted manually'
);
select lives_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000011') $$,
  'A failed report can be restarted'
);
select results_eq(
  $$ select status::text, generation_attempts::int, error_code, last_error_code, admin_retried_by_email
     from public.admin_list_online_reports('all', 'Strada 11') $$,
  $$ values ('queued', 0, null::text, 'report_pdf_failed', 'p12-admin@example.test') $$,
  'Restart resets the same report and preserves the legacy error and administrator'
);

set local request.jwt.claims = '{"sub":"af120000-0000-4000-8000-000000000004","role":"authenticated","user_roles":["admin"]}';

select results_eq(
  $$ select id from public.online_reports $$,
  $$ values ('af120000-0000-4000-8000-000000000018'::uuid) $$,
  'The QA admin can read their group only'
);
select results_eq(
  $$ select * from public.admin_online_report_counts() $$,
  $$ values (1::bigint, 0::bigint, 0::bigint, 1::bigint, 0::bigint) $$,
  'The QA admin gets only the QA figures'
);
select throws_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000012') $$,
  '42501', 'forbidden', 'The QA admin cannot restart a live report'
);

reset role;

select is(
  private.claim_next_online_report('af120000-0000-4000-8000-000000000099'),
  'af120000-0000-4000-8000-000000000011'::uuid, 'The same report is available to the worker after restart'
);

select private.claim_direct_online_report(
  'af120000-0000-4000-8000-000000000012', 'af120000-0000-4000-8000-000000000098'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"af120000-0000-4000-8000-000000000002","role":"authenticated","user_roles":["admin"]}';

select is(
  (select can_retry from public.admin_list_online_reports('failed', 'Strada 12')),
  false, 'A failed report awaiting CLI generation has no admin retry action'
);
select throws_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000012') $$,
  'P0001', 'report_not_retryable', 'Manual restart rejects a failed report with a live CLI lease'
);
select is(
  (select generation_claim_id from public.online_reports where id = 'af120000-0000-4000-8000-000000000012'),
  'af120000-0000-4000-8000-000000000098'::uuid,
  'Rejecting the conflict does not revoke the CLI lease'
);

reset role;

update public.online_reports set last_error_code = 'report_pdf_failed', last_error_at = now() - interval '40 days'
where id = 'af120000-0000-4000-8000-000000000012';
update public.online_reports set last_error_code = 'report_database_failed', last_error_at = now() - interval '2 hours'
where id = 'af120000-0000-4000-8000-000000000018';
update public.online_reports set error_code = 'generation_attempts_exhausted'
where id = 'af120000-0000-4000-8000-000000000018';
select private.fail_online_report(
  'af120000-0000-4000-8000-000000000012', 'report_pdf_failed', 'af120000-0000-4000-8000-000000000098'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"af120000-0000-4000-8000-000000000002","role":"authenticated","user_roles":["admin"]}';

select is(
  (select can_retry from public.admin_list_online_reports('failed', 'Strada 12')),
  true, 'A failed report can be restarted after the CLI releases its lease'
);

select is(
  (select attention from public.admin_online_report_counts()),
  3::bigint, 'The badge counts a new CLI failure even if its previous identical error is older than 30 days'
);
select lives_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000012') $$,
  'The admin can restart after the newer CLI failure'
);
select results_eq(
  $$ select last_error_code, last_error_at from public.admin_list_online_reports('all', 'Strada 12') $$,
  $$ values ('report_pdf_failed', now()) $$,
  'Restart preserves the timestamp of the most recent occurrence of the same error'
);

set local request.jwt.claims = '{"sub":"af120000-0000-4000-8000-000000000004","role":"authenticated","user_roles":["admin"]}';

select lives_ok(
  $$ select public.admin_retry_online_report('af120000-0000-4000-8000-000000000018') $$,
  'The QA admin can restart the exhausted QA report'
);
select results_eq(
  $$ select last_error_code, last_error_at from public.admin_list_online_reports('all', 'Strada 18') $$,
  $$ values ('report_database_failed', now() - interval '2 hours') $$,
  'The previous specific error and its timestamp survive a later generic failure'
);

reset role;
select private.set_test_account('af120000-0000-4000-8000-000000000001', true);

set local role authenticated;
set local request.jwt.claims = '{"sub":"af120000-0000-4000-8000-000000000004","role":"authenticated","user_roles":["admin"]}';

select results_eq(
  $$ select admin_retried_at is not null, admin_retried_by, admin_retried_by_email
     from public.admin_list_online_reports('all', 'Strada 12') $$,
  $$ values (true, null::uuid, null::text) $$,
  'A report moved to QA keeps its restart timestamp and hides the live admin identity'
);
select is(
  (select to_jsonb(r) ? 'admin_retried_by' from public.online_reports r
    where r.id = 'af120000-0000-4000-8000-000000000012'),
  false, 'The direct report row does not expose the private identity'
);
select throws_ok(
  $$ select * from private.online_report_retry_actors $$,
  '42501', null, 'The application admin cannot read the private audit table'
);

select * from finish();
rollback;
