begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

insert into auth.users (id, email)
values ('d1000000-0000-4000-8000-000000000001', 'retry-owner@example.test');

select id as sibiu_id from public.cities where slug = 'sibiu' \gset
select id as scoring_version_id from public.scoring_versions where kind = 'online' and is_active \gset

insert into public.score_snapshots (scoring_version_id, period, status, finished_at)
values (:'scoring_version_id', '2026-11-01', 'superseded', now())
returning id as snapshot_id \gset

insert into public.online_reports (id, owner_id, city_id, location, address_text, status, created_at)
values
  ('d1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001', :'sibiu_id',
    'SRID=4326;POINT(24.1520 45.7983)'::extensions.geography, 'Retry fixture', 'queued', now());

set local role authenticated;

select throws_ok(
  $$ select private.is_permanent_report_error('outside_coverage') $$,
  '42501', null, 'Authenticated users cannot call the classifier'
);

select throws_ok(
  $$ select private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000002', 'no_ready_snapshot', 1::smallint, null::uuid) $$,
  '42501', null, 'Authenticated users cannot retry a report through the worker function'
);

reset role;

select ok(
  has_function_privilege('smart_check_report_worker', 'private.retry_or_fail_online_report(uuid,text,smallint,uuid)', 'EXECUTE')
    and has_column_privilege('smart_check_report_worker', 'public.online_reports', 'retry_after', 'UPDATE')
    and has_column_privilege('smart_check_report_worker', 'public.online_reports', 'last_error_code', 'UPDATE')
    and has_column_privilege('smart_check_report_worker', 'public.online_reports', 'last_error_at', 'UPDATE'),
  'The restricted report role can record and schedule retries'
);

select is(
  private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000002', 'no_ready_snapshot', 1::smallint, null::uuid),
  'unchanged', 'A failure cannot change an unclaimed report'
);

select is(
  private.claim_next_online_report(),
  'd1000000-0000-4000-8000-000000000002'::uuid, 'The first attempt claims the report'
);

select is(
  private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000002', 'no_ready_snapshot', 1::smallint, null::uuid),
  'requeued', 'A claimed report can retry an error raised before generation starts'
);

select results_eq(
  $$ select status::text, error_code, last_error_code, last_error_at = now(), retry_after = now() + interval '2 minutes',
      claim_expires_at is null, generation_attempts::int
    from public.online_reports where id = 'd1000000-0000-4000-8000-000000000002' $$,
  $$ values ('queued'::text, null::text, 'no_ready_snapshot'::text, true, true, true, 1) $$,
  'The first retry retains the reason and releases the lease for two minutes'
);

select is(private.claim_next_online_report(), null, 'The delayed report is skipped');

update public.online_reports set retry_after = now()
where id = 'd1000000-0000-4000-8000-000000000002';

select is(
  private.claim_next_online_report('d1000000-0000-4000-8000-000000000102'),
  'd1000000-0000-4000-8000-000000000002'::uuid, 'The report is eligible at the retry timestamp'
);

select is(
  private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000002', 'report_database_failed', 1::smallint, null::uuid),
  'unchanged', 'An obsolete attempt cannot change the report after another claim'
);

select is(
  private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000002', 'report_database_failed', 2::smallint, null::uuid),
  'unchanged', 'The attempt number alone cannot replace the current lease ID'
);

select is(
  private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000002', 'report_pdf_failed', 2::smallint,
    'd1000000-0000-4000-8000-000000000102'),
  'requeued', 'The second transient error schedules one last retry'
);

select ok(
  (select retry_after = now() + interval '10 minutes' from public.online_reports
    where id = 'd1000000-0000-4000-8000-000000000002'),
  'The last retry is delayed by ten minutes'
);

update public.online_reports set retry_after = now()
where id = 'd1000000-0000-4000-8000-000000000002';

select is(
  private.claim_next_online_report(),
  'd1000000-0000-4000-8000-000000000002'::uuid, 'The third attempt is available when due'
);

select is(
  private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000002', 'report_database_failed', 3::smallint, null::uuid),
  'failed', 'A third transient error is final'
);

select results_eq(
  $$ select status::text, error_code, last_error_code, retry_after is null, claim_expires_at is null
    from public.online_reports where id = 'd1000000-0000-4000-8000-000000000002' $$,
  $$ values ('failed'::text, 'report_database_failed'::text, 'report_database_failed'::text, true, true) $$,
  'The terminal state carries the last real error'
);

insert into public.online_reports (id, owner_id, city_id, location, address_text, status)
values ('d1000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000001', :'sibiu_id',
  'SRID=4326;POINT(24.1520 45.7983)'::extensions.geography, 'Permanent failure fixture', 'queued');

select is(
  private.claim_next_online_report(),
  'd1000000-0000-4000-8000-000000000003'::uuid, 'The first attempt is granted for the next report'
);

select is(
  private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000003', 'outside_coverage', 1::smallint, null::uuid),
  'failed', 'A permanent error is final on the first attempt'
);

insert into public.online_reports (
  id, owner_id, city_id, location, address_text, status, snapshot_id,
  scoring_version_id, generated_at, claim_expires_at, generation_attempts
)
values ('d1000000-0000-4000-8000-000000000004', 'd1000000-0000-4000-8000-000000000001', :'sibiu_id',
  'SRID=4326;POINT(24.1520 45.7983)'::extensions.geography, 'Ready fixture', 'ready',
  :'snapshot_id', :'scoring_version_id', now(), now() + interval '15 minutes', 1);

select is(
  private.retry_or_fail_online_report('d1000000-0000-4000-8000-000000000004', 'report_pdf_failed', 1::smallint, null::uuid),
  'unchanged', 'A ready report ignores a late failure even with a lease'
);

select is(private.claim_next_online_report(), null, 'The queue skips ready and permanently failed reports');

insert into public.online_reports (
  id, owner_id, city_id, location, address_text, status, updated_at, claim_expires_at,
  generation_attempts, last_error_code, last_error_at
)
values
  ('d1000000-0000-4000-8000-000000000005', 'd1000000-0000-4000-8000-000000000001', :'sibiu_id',
    'SRID=4326;POINT(24.1520 45.7983)'::extensions.geography, 'Stale with error', 'generating',
    now() - interval '20 minutes', now() - interval '5 minutes', 3, 'report_pdf_failed', now() - interval '25 minutes'),
  ('d1000000-0000-4000-8000-000000000006', 'd1000000-0000-4000-8000-000000000001', :'sibiu_id',
    'SRID=4326;POINT(24.1520 45.7983)'::extensions.geography, 'Stale without error', 'generating',
    now() - interval '20 minutes', now() - interval '5 minutes', 3, null, null);

select is(private.claim_next_online_report(), null, 'The queue closes exhausted stale attempts without claiming them');
select results_eq(
  $$ select status::text, error_code, last_error_code, last_error_at from public.online_reports
     where id = 'd1000000-0000-4000-8000-000000000005' $$,
  $$ values ('failed', 'report_pdf_failed', 'report_pdf_failed', now() - interval '25 minutes') $$,
  'The exhausted lease preserves both the last recorded error and when it occurred'
);
select is(
  (select error_code from public.online_reports where id = 'd1000000-0000-4000-8000-000000000006'),
  'generation_attempts_exhausted', 'An exhausted lease without a recorded error uses the sentinel'
);

select private.claim_direct_online_report(
  'd1000000-0000-4000-8000-000000000005', 'd1000000-0000-4000-8000-000000000105'
);
select private.fail_online_report(
  'd1000000-0000-4000-8000-000000000005', 'report_pdf_failed', 'd1000000-0000-4000-8000-000000000105'
);

select results_eq(
  $$ select status::text, error_code, last_error_code, last_error_at, retry_after is null
     from public.online_reports where id = 'd1000000-0000-4000-8000-000000000005' $$,
  $$ values ('failed', 'report_pdf_failed', 'report_pdf_failed', now(), true) $$,
  'A new direct CLI failure refreshes the error timestamp, even with the same code, without retrying'
);

select * from finish();

rollback;
