begin;

create extension if not exists pgtap with schema extensions;

select plan(121);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000001'::uuid as ana_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'a0000000-0000-4000-8000-000000000006'::uuid as elena_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  'd0000000-0000-4000-8000-000000000003'::uuid as other_id,
  ((date_trunc('week', now() at time zone 'Europe/Bucharest')::date + 14) + time '11:00') at time zone 'Europe/Bucharest' as free_start,
  (select array_agg(id order by position) from public.consent_sections
   where consent_version_id = (select id from public.consent_versions where status = 'published')) as sections;

insert into storage.objects (bucket_id, name, metadata)
values ('inspection-media', 'd0000000-0000-4000-8000-000000000005/signature/owner.png', '{"mimetype": "image/png", "size": 2000}');

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_who text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', (select to_jsonb(fixture) ->> (p_who || '_id') from fixture),
      'role', 'authenticated',
      'user_roles', json_build_array(case when p_who in ('mihai', 'elena') then 'inspector' when p_who = 'admin' then 'admin' else 'user' end)
    )::text,
    true
  );
$$;

create function pg_temp.assign_visit(p_id uuid, p_starts_at timestamptz) returns void language sql security definer as $$
  delete from public.inspection_events where inspection_id = p_id;
  delete from private.inspection_visit_outcomes where inspection_id = p_id;
  delete from private.inspection_access_reports where inspection_id = p_id;
  update public.inspections
  set status = 'inspector_assigned', inspector_id = (select mihai_id from fixture), assigned_at = now(), client_moved_at = null,
    cancelled_at = null, cancelled_by = null, cancel_reason = null, cancel_code = null,
    starts_at = p_starts_at, ends_at = p_starts_at + interval '2 hours'
  where inspections.id = p_id;
  insert into public.inspection_events (inspection_id, kind, details)
  values (p_id, 'assigned', jsonb_build_object('inspector_id', (select mihai_id from fixture)));
$$;

create function pg_temp.visit() returns table (status text, inspector_id uuid, cancel_code text, client_moved_at timestamptz)
language sql security definer as $$
  select status::text, inspector_id, cancel_code::text, client_moved_at from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.outcome(p_id uuid default null) returns private.inspection_visit_outcomes language sql security definer as $$
  select outcomes from private.inspection_visit_outcomes as outcomes
  where inspection_id = coalesce(p_id, (select id from fixture)) order by superseded_at desc nulls first, created_at desc limit 1;
$$;

create function pg_temp.set_informed(p_id uuid, p_at timestamptz) returns void language sql security definer as $$
  update private.inspection_visit_outcomes set informed_at = p_at where inspection_id = p_id;
$$;

create function pg_temp.report_visit(p_id uuid, p_starts_at timestamptz) returns void language sql security definer as $$
  select pg_temp.assign_visit(p_id, p_starts_at);
  insert into private.inspection_access_reports (inspection_id, inspector_id, visit_starts_at, arrived_at, reason, reported_at)
  select p_id, mihai_id, p_starts_at, p_starts_at, 'nobody_answers', now() from fixture;
$$;

create function pg_temp.shift_visit(p_from timestamptz, p_to timestamptz) returns void language sql security definer as $$
  update public.inspections set starts_at = p_to, ends_at = p_to + interval '2 hours' where id = (select id from fixture);
  update private.inspection_visit_outcomes set visit_starts_at = p_to
  where inspection_id = (select id from fixture) and visit_starts_at = p_from;
$$;

create function pg_temp.seen() returns timestamptz language sql as $$
  select access_reported_at from public.admin_missed_inspections() where id = (select id from fixture);
$$;

create function pg_temp.notice() returns table (kind text, is_open boolean, choose_by timestamptz, can_reschedule boolean, can_cancel boolean)
language sql as $$
  select visit_notice, is_notice_open, mine.choose_by, mine.can_reschedule, mine.can_cancel
  from public.my_inspections() as mine where mine.id = (select id from fixture);
$$;

create function pg_temp.mark(p_reason public.no_access_reason, p_arrived_at timestamptz default now(), p_told_by text default null) returns uuid
language sql as $$
  select public.report_no_access((select id from fixture), p_reason, p_arrived_at, '{}', p_told_by);
$$;

set local role anon;
select throws_ok($$ select pg_temp.mark('unsafe') $$, '42501', null, 'A visitor cannot mark a visit');
select throws_ok($$ select public.resolve_visit((select id from fixture), 'we_missed') $$, '42501', null, 'A visitor cannot decide');
select throws_ok($$ select * from public.admin_awaiting_inspections() $$, '42501', null, 'A visitor cannot read the list');

set local role authenticated;
select throws_ok($$ select * from private.inspection_access_reports $$, '42501', null, 'The marks cannot be read directly');
select throws_ok($$ select * from private.inspection_visit_outcomes $$, '42501', null, 'The decisions cannot be read directly');
select throws_ok($$ select * from private.public_holidays $$, '42501', null, 'The holidays cannot be read directly');

select pg_temp.assign_visit((select id from fixture), now() - interval '14 minutes 59 seconds');
select pg_temp.sign_in('ion');
select throws_ok($$ select pg_temp.mark('unsafe') $$, '42501', 'forbidden', 'A client cannot mark a visit');
select throws_ok($$ select public.resolve_visit((select id from fixture), 'we_missed') $$, '42501', 'forbidden', 'A client cannot decide');
select throws_ok($$ select * from public.admin_awaiting_inspections() $$, '42501', 'forbidden', 'A client cannot read the list');
select throws_ok($$ select * from public.admin_visit_outcomes((select id from fixture)) $$, '42501', 'forbidden', 'A client cannot read the decisions');
select throws_ok($$ select public.record_client_call(gen_random_uuid()) $$, '42501', 'forbidden', 'A client cannot note a call');
select throws_ok(
  $$ select public.correct_visit_outcome(gen_random_uuid(), 'we_missed', 'x') $$, '42501', 'forbidden', 'A client cannot correct a decision'
);
select throws_ok($$ select public.dismiss_no_access_report((select id from fixture)) $$, '42501', 'forbidden', 'A client cannot dismiss a mark');
select pg_temp.sign_in('elena');
select throws_ok($$ select pg_temp.mark('unsafe') $$, 'P0001', 'inspection_not_found', 'Another inspector cannot mark the visit');

select pg_temp.sign_in('mihai');
select throws_ok(
  $$ select pg_temp.mark('nobody_answers', now() - interval '20 minutes') $$,
  'P0001', 'access_wait_not_over', 'One second under 15 minutes is refused'
);
select throws_ok($$ select pg_temp.mark('nobody_can_sign') $$, 'P0001', 'access_wait_not_over', 'Nobody to sign needs the wait');
select throws_ok($$ select pg_temp.mark('wrong_address') $$, 'P0001', 'access_wait_not_over', 'A wrong address needs the wait');
select throws_ok($$ select pg_temp.mark('wrong_phone') $$, 'P0001', 'access_wait_not_over', 'A wrong phone needs the wait');
select throws_ok($$ select pg_temp.mark('told_cancelled') $$, 'P0001', 'access_report_invalid', 'It must say who told them');
select throws_ok($$ select pg_temp.mark('unsafe', null) $$, 'P0001', 'access_report_invalid', 'The arrival is required');
select throws_ok(
  $$ select pg_temp.mark('unsafe', now() - interval '1 day') $$, 'P0001', 'access_report_invalid', 'The arrival is on the day of the visit'
);
select throws_ok(
  $$ select public.report_no_access((select id from fixture), 'unsafe', now(), '{}', null, repeat('a', 301)) $$,
  'P0001', 'cancel_reason_too_long', 'The note has at most 300 characters'
);
select lives_ok($$ select pg_temp.mark('entry_refused') $$, 'A clear refusal needs no wait');
select lives_ok($$ select public.withdraw_no_access_report((select id from fixture)) $$, 'The inspector got in after all');
select lives_ok($$ select pg_temp.mark('told_cancelled', now(), 'other') $$, 'Being told it is off needs no wait');
select public.withdraw_no_access_report((select id from fixture));
select throws_ok(
  $$ select public.withdraw_no_access_report((select id from fixture)) $$, 'P0001', 'access_report_missing', 'There is nothing left to withdraw'
);

select pg_temp.assign_visit((select id from fixture), now() + interval '1 day');
select throws_ok($$ select pg_temp.mark('unsafe') $$, 'P0001', 'inspection_not_startable', 'A visit on another day cannot be marked');

select pg_temp.assign_visit((select id from fixture), now() - interval '30 minutes');
select is(public.record_inspection_arrival((select id from fixture)), now(), 'The server keeps its own time of arrival');
select is(cardinality(public.record_inspection_call((select id from fixture))), 1, 'A call is recorded');
select throws_ok(
  $$ select pg_temp.mark('nobody_answers', null) $$, 'P0001', 'access_wait_not_over', 'For a late arrival the wait runs from the arrival'
);
select pg_temp.assign_visit((select id from fixture), now() - interval '15 minutes');
select lives_ok(
  $$ select pg_temp.mark('nobody_answers', now() - interval '15 minutes') $$, 'After exactly 15 minutes the visit can be marked'
);
select is(
  pg_temp.mark('unsafe'), pg_temp.mark('nobody_answers'), 'Sending it again returns the same mark'
);
select results_eq(
  $$ select access_reported_at, access_reason::text from public.inspector_agenda(now() - interval '1 day', now() + interval '1 day')
     where id = (select id from fixture) $$,
  $$ values (now(), 'nobody_answers') $$, 'The agenda carries the first mark'
);
select results_eq(
  $$ select arrived_at, access_reported_at from public.inspector_workspace((select id from fixture)) $$,
  $$ values (now() - interval '15 minutes', now()) $$, 'The open file carries it too'
);
select throws_ok(
  $$ select public.start_inspection((select id from fixture), 'Ion Țurcanu', 'ro',
       'd0000000-0000-4000-8000-000000000005/signature/owner.png', (select sections from fixture)) $$,
  'P0001', 'access_report_active', 'A marked visit cannot be started'
);
select throws_ok(
  $$ select public.refuse_inspection_consent((select id from fixture)) $$, 'P0001', 'access_report_active', 'Nor closed for a refused agreement'
);

select pg_temp.sign_in('ion');
select results_eq(
  $$ select * from pg_temp.notice() $$, $$ values (null::text, null::boolean, null::timestamptz, false, false) $$,
  'The client sees no change until an administrator decides'
);
select is_empty(
  $$ select 1 from public.inspection_history((select id from fixture)) where kind::text like 'access%' $$, 'Nor in the history'
);

select pg_temp.sign_in('admin');
select results_eq(
  $$ select access_reason::text, is_late_arrival, reported_by_name is not null, previous_no_access_at
     from public.admin_missed_inspections() where id = (select id from fixture) $$,
  $$ values ('nobody_answers', false, true, null::timestamptz) $$, 'The administrator sees the mark before the visit ends'
);
reset role;
select private.release_inspector_visits((select mihai_id from fixture), 'inspector_removed');
set local role authenticated;
select results_eq(
  $$ select inspector_id, access_reason::text from public.admin_missed_inspections() where id = (select id from fixture) $$,
  $$ values (null::uuid, 'nobody_answers') $$, 'The mark stays when the inspector loses the visit'
);
select lives_ok($$ select public.dismiss_no_access_report((select id from fixture), 'Marcaj greșit') $$, 'A mistaken mark is dismissed');
select is((select status from pg_temp.visit()), 'scheduled', 'The visit stays where it was');

select pg_temp.assign_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.sign_in('mihai');
select pg_temp.mark('nobody_answers', now() - interval '20 minutes');
select pg_temp.sign_in('admin');
select throws_ok(
  $$ select public.resolve_visit((select id from fixture), 'we_cannot_come', pg_temp.seen()) $$, 'P0001', 'visit_outcome_invalid',
  'After the start we can no longer cancel in advance'
);
select throws_ok(
  $$ select public.resolve_visit((select id from fixture), 'no_access_client') $$, 'P0001', 'access_report_changed',
  'A mark the administrator has not seen refuses the decision'
);
select throws_ok(
  $$ select public.resolve_visit((select id from fixture), 'no_access_client', pg_temp.seen() - interval '1 minute') $$,
  'P0001', 'access_report_changed', 'So does an older mark'
);
select lives_ok($$ select public.resolve_visit((select id from fixture), 'no_access_client', pg_temp.seen()) $$, 'The administrator confirms no access');
select results_eq(
  $$ select status, inspector_id, cancel_code from pg_temp.visit() $$, $$ values ('awaiting_reschedule', null::uuid, null::text) $$,
  'The hour and the inspector are free'
);
select ok((pg_temp.outcome()).is_counted, 'The first visit counts');
select is_empty(
  $$ select 1 from public.admin_inspections(now() - interval '1 day', now() + interval '1 day') where id = (select id from fixture) $$,
  'It is not on the calendar'
);
select is_empty(
  $$ select 1 from public.admin_inspections(now() - interval '1 day', now() + interval '1 day', null, true) where id = (select id from fixture) $$,
  'Nor waiting for an inspector'
);
select is_empty($$ select 1 from public.admin_missed_inspections() where id = (select id from fixture) $$, 'Nor among the missed ones');
select results_eq(
  $$ select outcome::text, informed_at, choose_by, is_overdue from public.admin_awaiting_inspections() where id = (select id from fixture) $$,
  $$ values ('no_access_client', null::timestamptz, null::timestamptz, false) $$, 'It waits for the client to be informed, with no deadline'
);
select throws_ok(
  $$ select public.resolve_visit((select id from fixture), 'we_missed', pg_temp.seen()) $$, 'P0001', 'inspection_locked', 'A second decision is a correction'
);

select pg_temp.sign_in('mihai');
select throws_ok(
  $$ select public.withdraw_no_access_report((select id from fixture)) $$, 'P0001', 'inspection_not_found',
  'After the decision the inspector can no longer withdraw'
);
select is(public.inspector_visit_outcome((select id from fixture)), 'closed_by_office', 'And learns that the office closed it');
select is_empty($$ select 1 from public.inspector_cancelled_visits() where id = (select id from fixture) $$, 'It is not a cancelled trip');

select pg_temp.sign_in('ana');
select throws_ok($$ select public.open_visit_notice((select id from fixture)) $$, 'P0001', 'inspection_not_found', 'Another client cannot open it');
select pg_temp.sign_in('ion');
select results_eq(
  $$ select * from pg_temp.notice() $$, $$ values ('no_access', false, null::timestamptz, true, true) $$, 'The client can choose or give up'
);
select isnt(public.open_visit_notice((select id from fixture)), null, 'Opening the message starts the deadline');
select ok((select is_open and choose_by > now() + interval '2 days' from pg_temp.notice()), 'The deadline is shown');
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$, 'The client chooses another day'
);
select results_eq(
  $$ select status, client_moved_at from pg_temp.visit() $$, $$ values ('scheduled', null::timestamptz) $$, 'The single move is not used'
);
select results_eq(
  $$ select * from pg_temp.notice() $$, $$ values (null::text, null::boolean, null::timestamptz, true, true) $$, 'The message is gone'
);

select pg_temp.sign_in('admin');
select throws_ok(
  $$ select public.correct_visit_outcome((pg_temp.outcome()).id, 'no_access_other', ' ') $$, 'P0001', 'cancel_reason_required',
  'A correction needs a reason'
);
select throws_ok(
  $$ select public.correct_visit_outcome((pg_temp.outcome()).id, 'client_declined', 'x') $$, 'P0001', 'visit_outcome_invalid',
  'A booking that goes on cannot become given up'
);
select lives_ok(
  $$ select public.correct_visit_outcome((pg_temp.outcome()).id, 'no_access_other', 'Urgență dovedită') $$, 'The decision is corrected later'
);
select results_eq(
  $$ select outcome::text, is_counted, reason, access_reason::text from public.admin_visit_outcomes((select id from fixture)) $$,
  $$ values ('no_access_other', false, 'Urgență dovedită', 'nobody_answers') $$, 'The corrected visit no longer counts'
);
select results_eq(
  $$ select details ->> 'from', details ->> 'to', details ->> 'note', actor_name is not null
     from public.inspection_history((select id from fixture)) where kind = 'visit_corrected' $$,
  $$ values ('no_access_client', 'no_access_other', 'Urgență dovedită', true) $$, 'The history keeps both versions'
);
select is((select status from pg_temp.visit()), 'scheduled', 'The new day stays booked');

select pg_temp.assign_visit((select id from fixture), now() - interval '40 minutes');
select pg_temp.sign_in('mihai');
select pg_temp.mark('nobody_answers', now() - interval '24 minutes 59 seconds');
select pg_temp.sign_in('admin');
select public.resolve_visit((select id from fixture), 'no_access_client', pg_temp.seen());
select is((pg_temp.outcome()).is_counted, false, 'Arriving more than 15 minutes late, the visit does not count');
select public.correct_visit_outcome(
  (pg_temp.outcome()).id, 'no_access_client', 'A acceptat la telefon', now() - interval '45 minutes', now() - interval '30 minutes'
);
select ok((pg_temp.outcome()).is_counted, 'Unless the client accepted the later hour by phone');

select pg_temp.assign_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.sign_in('mihai');
select pg_temp.mark('unsafe', now() - interval '20 minutes');
select pg_temp.sign_in('admin');
select public.resolve_visit((select id from fixture), 'no_access_client', pg_temp.seen());
select is((pg_temp.outcome()).is_counted, false, 'An unsafe situation never counts');
select pg_temp.assign_visit((select id from fixture), now() - interval '20 minutes');
select throws_ok(
  $$ select public.resolve_visit((select id from fixture), 'no_access_client', now()) $$, 'P0001', 'access_report_changed',
  'A mark withdrawn meanwhile refuses the decision'
);
select public.resolve_visit((select id from fixture), 'no_access_client', pg_temp.seen());
select is((pg_temp.outcome()).is_counted, false, 'Without a mark there is no proof, so it does not count');

select pg_temp.assign_visit((select id from fixture), now() - interval '20 minutes');
select public.resolve_visit((select id from fixture), 'client_declined', pg_temp.seen(), 'A spus la telefon');
select results_eq(
  $$ select status, cancel_code from pg_temp.visit() $$, $$ values ('cancelled', 'client_declined') $$, 'A client who gave up is cancelled'
);
select is((pg_temp.outcome()).is_counted, false, 'And it does not count');

select pg_temp.assign_visit((select other_id from fixture), now() - interval '3 days');
reset role;
insert into private.inspection_visit_outcomes (inspection_id, visit_starts_at, outcome, is_counted, informed_at)
select other_id, now() - interval '3 days', 'no_access_client', true, now() - interval '24 hours 20 minutes' from fixture;
update public.inspections set requested_by = (select ion_id from fixture) where id = (select other_id from fixture);
set local role authenticated;

select pg_temp.assign_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.sign_in('mihai');
select pg_temp.mark('nobody_answers', now() - interval '20 minutes');
select pg_temp.sign_in('admin');
select public.resolve_visit((select id from fixture), 'no_access_client', pg_temp.seen());
select results_eq(
  $$ select status, cancel_code from pg_temp.visit() $$, $$ values ('cancelled', 'no_access') $$, 'The second counted visit is cancelled'
);
select pg_temp.sign_in('ion');
select results_eq(
  $$ select visit_notice, previous_no_access_at from public.my_inspections() where id = (select id from fixture) $$,
  $$ values ('second_no_access', now() - interval '3 days') $$, 'The client learns about both visits'
);

select pg_temp.set_informed((select other_id from fixture), now() - interval '24 hours 19 minutes 59 seconds');
select pg_temp.assign_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.sign_in('mihai');
select pg_temp.mark('nobody_answers', now() - interval '20 minutes');
select pg_temp.sign_in('admin');
select public.resolve_visit((select id from fixture), 'no_access_client', pg_temp.seen());
select results_eq(
  $$ select status, (pg_temp.outcome()).is_counted from pg_temp.visit() $$, $$ values ('awaiting_reschedule', false) $$,
  'Warned less than 24 hours before, the second visit does not count'
);

select lives_ok($$ select public.record_client_call((pg_temp.outcome()).id) $$, 'The administrator notes the call');
select results_eq(
  $$ select is_informed_by_phone, choose_by is not null, is_overdue from public.admin_awaiting_inspections() where id = (select id from fixture) $$,
  $$ values (true, true, false) $$, 'From then the deadline runs'
);
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture)) $$, 'P0001', 'cancel_reason_required', 'Before the deadline a cancellation needs a reason'
);
select pg_temp.set_informed((select id from fixture), now() - interval '20 days');
select ok((select is_overdue from public.admin_awaiting_inspections() where id = (select id from fixture)), 'After it the visit shows as unanswered');
select public.cancel_inspection((select id from fixture));
select is((select cancel_code from pg_temp.visit()), 'no_answer', 'The administrator closes it as unanswered');

select pg_temp.assign_visit((select id from fixture), now() + interval '1 hour');
select public.resolve_visit((select id from fixture), 'we_cannot_come', pg_temp.seen());
select pg_temp.sign_in('mihai');
select results_eq(
  $$ select is_cancelled_by_client from public.inspector_cancelled_visits() where id = (select id from fixture) $$, $$ values (false) $$,
  'The inspector learns not to travel'
);
select pg_temp.sign_in('ion');
select is((select kind from pg_temp.notice()), 'we_cannot_come', 'The client learns that we cannot come');
select public.cancel_inspection((select id from fixture));
select is((select cancel_code from pg_temp.visit()), 'client_cancelled', 'The client gives up');

select pg_temp.sign_in('admin');
select pg_temp.assign_visit((select id from fixture), (select free_start from fixture));
select public.resolve_visit((select id from fixture), 'we_cannot_come');
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture), true) $$,
  'An administrator puts the visit back at the hour we had cancelled'
);
select public.assign_inspector((select id from fixture), (select mihai_id from fixture));
select pg_temp.shift_visit((select free_start from fixture), now() + interval '1 hour');
select pg_temp.sign_in('mihai');
select is_empty(
  $$ select 1 from public.inspector_cancelled_visits() where id = (select id from fixture) $$,
  'The same inspector, sent again at that hour, is not told to stay home'
);
select pg_temp.sign_in('ion');
select is((select kind from pg_temp.notice()), null, 'The old decision no longer speaks to the client');
select public.cancel_inspection((select id from fixture));
select pg_temp.sign_in('mihai');
select results_eq(
  $$ select is_cancelled_by_client from public.inspector_cancelled_visits() where id = (select id from fixture) $$, $$ values (true) $$,
  'A late cancellation of the new booking still reaches the inspector, once'
);
select is(public.inspector_visit_outcome((select id from fixture)), 'cancelled_by_client', 'And names the client');
select pg_temp.sign_in('admin');
select isnt(
  (select inspector_phone from public.admin_cancelled_inspections() where id = (select id from fixture)), null,
  'The administrator still gets the phone of the inspector'
);

select pg_temp.assign_visit((select id from fixture), (select free_start from fixture));
select public.resolve_visit((select id from fixture), 'we_cannot_come');
select pg_temp.sign_in('ion');
select public.reschedule_inspection((select id from fixture), (select free_start from fixture) + interval '1 day');
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select free_start from fixture)) $$,
  'The client chooses another day and then returns to the first hour'
);
select pg_temp.sign_in('admin');
select lives_ok($$ select public.resolve_visit((select id from fixture), 'we_cannot_come') $$, 'That hour can be decided again');
select is((select count(*)::integer from public.admin_visit_outcomes((select id from fixture))), 2, 'Both decisions stay in the history');
select is(
  (select count(*)::integer from public.admin_awaiting_inspections() where id = (select id from fixture)), 1, 'Only the last one is in force'
);

select pg_temp.report_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.report_visit((select other_id from fixture), now() - interval '5 hours');
select public.resolve_visit((select id from fixture), 'no_access_client', now());
select public.resolve_visit((select other_id from fixture), 'no_access_client', now());
select results_eq(
  $$ select (pg_temp.outcome()).is_counted, (pg_temp.outcome((select other_id from fixture))).is_counted $$, $$ values (true, false) $$,
  'Deciding the later visit first, only one counts without a warning'
);
select public.correct_visit_outcome((pg_temp.outcome((select other_id from fixture))).id, 'no_access_client', 'Alt motiv');
select is((pg_temp.outcome((select other_id from fixture))).is_counted, false, 'Correcting its reason does not make both count');

select pg_temp.report_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.report_visit((select other_id from fixture), now() - interval '5 hours');
select public.resolve_visit((select other_id from fixture), 'no_access_other', now());
select public.resolve_visit((select id from fixture), 'no_access_client', now());
select public.correct_visit_outcome((pg_temp.outcome((select other_id from fixture))).id, 'no_access_client', 'A fost clientul');
select results_eq(
  $$ select (pg_temp.outcome()).is_counted, (pg_temp.outcome((select other_id from fixture))).is_counted $$, $$ values (true, false) $$,
  'An earlier visit corrected later does not count next to one already counted'
);

select pg_temp.report_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.report_visit((select other_id from fixture), now() - interval '3 days');
select public.resolve_visit((select other_id from fixture), 'no_access_client', now());
select pg_temp.set_informed((select other_id from fixture), now() - interval '2 days');
select public.resolve_visit((select id from fixture), 'no_access_client', now());
select public.correct_visit_outcome((pg_temp.outcome((select other_id from fixture))).id, 'no_access_client', 'Text mai clar');
select results_eq(
  $$ select is_counted, informed_at from pg_temp.outcome((select other_id from fixture)) $$, $$ values (true, now() - interval '2 days') $$,
  'Correcting only the reason keeps the warning'
);
select public.correct_visit_outcome((pg_temp.outcome()).id, 'no_access_client', 'Text mai clar');
select ok((pg_temp.outcome()).is_counted, 'So the second visit still counts after its own correction');
select public.correct_visit_outcome((pg_temp.outcome((select other_id from fixture))).id, 'we_missed', 'Nu am ajuns noi');
select results_eq(
  $$ select is_counted, informed_at from pg_temp.outcome((select other_id from fixture)) $$, $$ values (false, null::timestamptz) $$,
  'Changing the outcome removes the warning'
);
select ok((pg_temp.outcome()).is_counted, 'The other one counts as the first');

select pg_temp.report_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.assign_visit((select other_id from fixture), now() + interval '10 days');
reset role;
insert into private.inspection_visit_outcomes (inspection_id, visit_starts_at, outcome, is_counted, informed_at, superseded_at)
select other_id, now() - interval '5 days', 'no_access_client'::public.visit_outcome, true, now() - interval '4 days', now() from fixture
union all
select other_id, now() - interval '2 days', 'no_access_client', true, null, now() from fixture;
create temporary table warning as
select id from private.inspection_visit_outcomes
where inspection_id = (select other_id from fixture) and informed_at is not null;
grant select on warning to authenticated;
set local role authenticated;
select public.resolve_visit((select id from fixture), 'no_access_client', now());
select is((select cancel_code from pg_temp.visit()), 'no_access', 'Warned about the first of two earlier visits, the third counts');
select public.correct_visit_outcome((select id from warning), 'we_missed', 'Nu am ajuns noi');
select is((pg_temp.outcome()).is_counted, false, 'Without that warning it no longer counts next to the one the client did not know about');
select results_eq(
  $$ select details ->> 'was_counted', details ->> 'is_counted', details ->> 'is_recount'
     from public.inspection_history((select id from fixture)) where kind = 'visit_corrected' $$,
  $$ values ('true', 'false', 'true') $$, 'The history says so'
);
select is((select status from pg_temp.visit()), 'cancelled', 'A cancelled visit is not opened again');

select pg_temp.report_visit((select id from fixture), now() - interval '20 minutes');
select pg_temp.assign_visit((select other_id from fixture), now() + interval '10 days');
reset role;
drop table warning;
insert into private.inspection_visit_outcomes (inspection_id, visit_starts_at, outcome, is_counted, informed_at, superseded_at, created_at)
select other_id, now() - interval '5 days', 'no_access_client'::public.visit_outcome, true, now() - interval '4 days', now(), now() from fixture
union all
select other_id, now() - interval '20 minutes', 'no_access_client', true, null, now(), now() - interval '1 minute' from fixture;
create temporary table warning as
select id from private.inspection_visit_outcomes
where inspection_id = (select other_id from fixture) and informed_at is not null;
grant select on warning to authenticated;
set local role authenticated;
select public.resolve_visit((select id from fixture), 'no_access_client', now());
select ok((pg_temp.outcome()).is_counted, 'Warned before, two visits at the same hour both count');
select public.correct_visit_outcome((select id from warning), 'we_missed', 'Nu am ajuns noi');
select results_eq(
  $$ select (pg_temp.outcome()).is_counted, visits.is_counted from public.admin_visit_outcomes((select other_id from fixture)) as visits
     where visits.visit_starts_at = now() - interval '20 minutes' $$,
  $$ values (false, true) $$, 'Without the warning only the one decided first still counts'
);

select pg_temp.report_visit((select id from fixture), now() - interval '20 minutes');
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), now() - interval '20 minutes', true) $$,
  'P0001', 'slot_taken', 'An administrator cannot move a visit to the hour it already has'
);
select is(pg_temp.seen(), now(), 'And the mark of the inspector stays');
select throws_ok(
  $$ select public.resolve_visit((select id from fixture), 'no_access_client', now(), null, now() - interval '30 minutes') $$,
  'P0001', 'visit_outcome_invalid', 'A call about a delay needs the agreed hour'
);
select throws_ok(
  $$ select public.resolve_visit((select id from fixture), 'no_access_client', now(), null, now() + interval '1 minute', now() + interval '2 minutes') $$,
  'P0001', 'visit_outcome_invalid', 'The call cannot be in the future'
);
select throws_ok(
  $$ select public.resolve_visit((select id from fixture), 'no_access_client', now(), null, now() - interval '30 minutes', now() + interval '9 days') $$,
  'P0001', 'visit_outcome_invalid', 'The agreed hour is on the day of the visit'
);

select pg_temp.assign_visit((select id from fixture), now() - interval '5 minutes');
select public.cancel_inspection((select id from fixture), 'Nu mai ajungem');
select isnt(
  (select inspector_phone from public.admin_cancelled_inspections() where id = (select id from fixture)), null,
  'Cancelled after the start, the inspector may still be on the way'
);
select pg_temp.sign_in('mihai');
select results_eq(
  $$ select is_cancelled_by_client from public.inspector_cancelled_visits() where id = (select id from fixture) $$, $$ values (false) $$,
  'And is told not to travel'
);

select pg_temp.assign_visit((select id from fixture), now() + interval '30 minutes');
select pg_temp.sign_in('mihai');
select throws_ok(
  $$ select public.start_inspection((select id from fixture), 'Ion Țurcanu', 'ro',
       'd0000000-0000-4000-8000-000000000005/signature/owner.png', (select sections from fixture)) $$,
  'P0001', 'early_start_not_agreed', 'Before the hour the inspection needs the agreement of the client'
);
select lives_ok(
  $$ select public.start_inspection((select id from fixture), 'Ion Țurcanu', 'ro',
       'd0000000-0000-4000-8000-000000000005/signature/owner.png', (select sections from fixture), null, null, now() - interval '5 minutes') $$,
  'With the time of the call it starts'
);

reset role;
select is(
  private.reply_deadline('2027-01-14 10:00+02'), '2027-01-19 23:59:59+02'::timestamptz, 'Told on Thursday, the client has until Tuesday'
);
select is(
  private.reply_deadline('2027-04-29 10:00+03'), '2027-05-06 23:59:59+03'::timestamptz, 'Easter holidays and weekends are skipped'
);

select * from finish();
rollback;
