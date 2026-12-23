begin;

create extension if not exists pgtap with schema extensions;

select plan(61);

create temporary table fixture as
select
  'a0000000-0000-4000-8000-000000000003'::uuid as ion_id,
  'a0000000-0000-4000-8000-000000000004'::uuid as admin_id,
  'a0000000-0000-4000-8000-000000000005'::uuid as mihai_id,
  'a0000000-0000-4000-8000-000000000006'::uuid as elena_id,
  'af800000-0000-4000-8000-000000000001'::uuid as qa_admin_id,
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  ((date_trunc('week', now() at time zone 'Europe/Bucharest')::date + 14) + time '11:00') at time zone 'Europe/Bucharest' as new_start;

insert into auth.users (id, email, raw_user_meta_data)
values ((select qa_admin_id from fixture), 'blocked-fixture-qa-admin@example.test', '{}');
update public.user_roles set role = 'admin' where user_id = (select qa_admin_id from fixture);
select private.set_test_account((select qa_admin_id from fixture), true);

grant select on fixture to authenticated, anon;

create function pg_temp.sign_in(p_user_id uuid, p_role text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated', 'user_roles', json_build_array(p_role))::text,
    true
  );
$$;

create function pg_temp.reset_visit(p_starts_at timestamptz, p_status public.inspection_status, p_inspector_id uuid)
returns void language sql security definer as $$
  delete from public.inspection_events where inspection_id = (select id from fixture);
  update public.inspections
  set status = p_status, inspector_id = p_inspector_id, starts_at = p_starts_at, ends_at = p_starts_at + interval '2 hours',
    assigned_at = null, cancelled_at = null, cancelled_by = null, cancel_reason = null, cancel_code = null,
    review_status = case when p_status = 'completed' then 'changes_requested' else 'not_submitted' end::public.inspection_review_status,
    changes_requested_at = case when p_status = 'completed' then now() end,
    submitted_at = case when p_status = 'completed' then now() end,
    started_at = case when p_status in ('in_progress', 'completed') then p_starts_at end,
    form_version_id = case when p_status in ('in_progress', 'completed')
      then (select form.id from public.inspection_form_versions as form where form.status = 'published') end
  where inspections.id = (select id from fixture);
$$;

create function pg_temp.add_event(p_kind public.inspection_event_kind, p_details jsonb, p_age interval)
returns void language sql security definer as $$
  insert into public.inspection_events (inspection_id, kind, details, created_at)
  select id, p_kind, p_details, now() - p_age from fixture;
$$;

create function pg_temp.visit() returns table (
  status text, code text, reason text, inspector uuid, cancelled_by uuid
) language sql security definer as $$
  select status::text, cancel_code::text, cancel_reason, inspector_id, cancelled_by
  from public.inspections where id = (select id from fixture);
$$;

create function pg_temp.last_details(p_kind public.inspection_event_kind) returns jsonb language sql security definer as $$
  select details from public.inspection_events
  where inspection_id = (select id from fixture) and kind = p_kind order by created_at desc limit 1;
$$;

create function pg_temp.set_inspector(p_is_active boolean, p_role public.app_role) returns void language sql security definer as $$
  update public.inspector_profiles set is_active = p_is_active where user_id = (select mihai_id from fixture);
  update public.user_roles set role = p_role where user_id = (select mihai_id from fixture);
$$;

create function pg_temp.set_signature(p_exists boolean) returns void language plpgsql security definer as $$
begin
  if p_exists then
    insert into storage.objects (bucket_id, name) select 'inspection-media', id::text || '/signature/owner.png' from fixture;
  else
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.objects where bucket_id = 'inspection-media' and name = (select id::text || '/signature/owner.png' from fixture);
  end if;
end;
$$;

select is(private.trim_text(E' \n\t a b \r\n'), 'a b', 'Spaces, tabs and new lines are cut from both ends');
select is(private.trim_text(E'\n\t \u00a0'), null, 'A text made only of spaces is empty');

set local role anon;
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'other', 'x') $$, '42501', null,
  'A visitor cannot resolve a visit'
);
select throws_ok(
  $$ select public.refuse_inspection_consent((select id from fixture)) $$, '42501', null, 'A visitor cannot refuse'
);
select throws_ok($$ select * from public.admin_missed_inspections() $$, '42501', null, 'A visitor has no missed list');
select throws_ok($$ select * from public.admin_cancelled_inspections() $$, '42501', null, 'A visitor has no cancelled list');

set local role authenticated;
select pg_temp.sign_in((select ion_id from fixture), 'user');
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'other', 'x') $$, '42501', 'forbidden',
  'A client cannot resolve a visit'
);
select throws_ok($$ select * from public.admin_missed_inspections() $$, '42501', 'forbidden', 'A client has no missed list');
select throws_ok(
  $$ select * from public.admin_cancelled_inspections() $$, '42501', 'forbidden', 'A client has no cancelled list'
);
select throws_ok(
  $$ select cancel_code from public.inspections $$, '42501', null, 'The code cannot be read from the table'
);

select pg_temp.reset_visit(now() - interval '3 hours', 'inspector_assigned', (select mihai_id from fixture));
select throws_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select new_start from fixture)) $$,
  'P0001', 'inspection_locked', 'A client cannot move a visit that has started or passed'
);
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture)) $$,
  'P0001', 'inspection_locked', 'A client cannot cancel a visit that has started or passed'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select results_eq(
  $$ select status::text, inspector_name is not null, former_inspector_name from public.admin_missed_inspections()
     where id = (select id from fixture) $$,
  $$ values ('inspector_assigned'::text, true, null::text) $$, 'A passed visit with an inspector is in the missed list'
);
select throws_ok(
  $$ select public.assign_inspector((select id from fixture), (select mihai_id from fixture)) $$,
  'P0001', 'inspection_time_passed', 'Nobody is assigned after the end time'
);
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select new_start from fixture)) $$,
  'An admin moves a passed visit'
);
select is((select starts_at from public.inspections where id = (select id from fixture)), (select new_start from fixture),
  'The visit has the new day');
select is_empty(
  $$ select 1 from public.admin_missed_inspections() where id = (select id from fixture) $$, 'It leaves the missed list'
);

select pg_temp.reset_visit(now() - interval '30 minutes', 'inspector_assigned', (select mihai_id from fixture));
select is_empty(
  $$ select 1 from public.admin_missed_inspections() where id = (select id from fixture) $$,
  'A visit is not missed before its end time'
);
select lives_ok(
  $$ select public.reschedule_inspection((select id from fixture), (select new_start from fixture)) $$,
  'An admin moves a visit between its start and its end'
);

select pg_temp.reset_visit(now() - interval '3 hours', 'scheduled', null);
select pg_temp.add_event('assigned', jsonb_build_object('inspector_id', (select mihai_id from fixture)), interval '3 days');
select pg_temp.add_event('unassigned', '{"reason": "inspector_removed"}', interval '2 days');
select is(
  (select former_inspector_name from public.admin_missed_inspections() where id = (select id from fixture)),
  (select full_name from public.profiles where id = (select mihai_id from fixture)),
  'A visit that lost its inspector names the former one'
);
select pg_temp.add_event('rescheduled', '{"kept_inspector": false}', interval '1 day');
select is(
  (select former_inspector_name from public.admin_missed_inspections() where id = (select id from fixture)), null,
  'An inspector of an earlier day is not named'
);

select pg_temp.sign_in((select qa_admin_id from fixture), 'admin');
select is_empty(
  $$ select 1 from public.admin_missed_inspections() where id = (select id from fixture) $$,
  'A test admin does not see real missed visits'
);
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'other', 'x') $$, null, null,
  'A test admin cannot resolve a real visit'
);

select pg_temp.sign_in((select admin_id from fixture), 'admin');
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'consent_refused') $$,
  'P0001', 'missed_code_invalid', 'Only the codes of a missed visit are accepted'
);
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), null) $$,
  'P0001', 'missed_code_invalid', 'A code is needed'
);
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'client_declined', null, (select new_start from fixture)) $$,
  'P0001', 'missed_code_invalid', 'A client who gave up is not moved to another day'
);
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'other', E' \n\t') $$,
  'P0001', 'cancel_reason_required', 'Another reason needs a text'
);
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'other', repeat('a', 301)) $$,
  'P0001', 'cancel_reason_too_long', 'The text has at most 300 characters'
);
select lives_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'no_inspector', E' Fără inspector \n', (select new_start from fixture)) $$,
  'An admin moves a missed visit with its reason'
);
select results_eq(
  $$ select pg_temp.last_details('rescheduled') ->> 'code', pg_temp.last_details('rescheduled') ->> 'note' $$,
  $$ values ('no_inspector', 'Fără inspector') $$, 'The reason of a move stays in the event'
);
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'no_inspector') $$,
  'P0001', 'inspection_not_missed', 'A visit in the future is not missed'
);

select pg_temp.reset_visit(now() - interval '3 hours', 'inspector_assigned', (select mihai_id from fixture));
select lives_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'inspector_missed', 'Motiv') $$,
  'An admin cancels a missed visit'
);
select results_eq(
  $$ select * from pg_temp.visit() $$,
  $$ select 'cancelled', 'inspector_missed', 'Motiv', null::uuid, admin_id from fixture $$,
  'The visit keeps its code, reason and author'
);
select results_eq(
  $$ select cancel_code::text, cancel_reason, inspector_name = (select full_name from public.profiles where id = (select mihai_id from fixture)),
     cancelled_by_name is not null, total_count >= 1 from public.admin_cancelled_inspections() where id = (select id from fixture) $$,
  $$ values ('inspector_missed'::text, 'Motiv'::text, true, true, true) $$,
  'The cancelled list has the reason, the author and the inspector of that time'
);
select throws_ok(
  $$ select public.resolve_missed_inspection((select id from fixture), 'other', 'x') $$,
  'P0001', 'inspection_locked', 'A cancelled visit is closed'
);
select pg_temp.sign_in((select qa_admin_id from fixture), 'admin');
select is_empty(
  $$ select 1 from public.admin_cancelled_inspections() where id = (select id from fixture) $$,
  'A test admin does not see real cancelled visits'
);

select pg_temp.reset_visit(now() + interval '30 hours', 'inspector_assigned', (select mihai_id from fixture));
select pg_temp.sign_in((select ion_id from fixture), 'user');
select lives_ok($$ select public.cancel_inspection((select id from fixture)) $$, 'A client cancels a future visit');
select is((select code from pg_temp.visit()), 'client_cancelled', 'It is marked as cancelled by the client');
select is(
  pg_temp.last_details('cancelled') ->> 'previous_inspector_id', (select mihai_id::text from fixture),
  'The inspector is kept when the client cancels'
);

select pg_temp.reset_visit(now() - interval '5 hours', 'in_progress', (select mihai_id from fixture));
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), 'x') $$, 'P0001', 'inspection_locked',
  'A client cannot cancel an inspection in progress'
);
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), E'\n\t') $$, 'P0001', 'cancel_reason_required',
  'An abandoned inspection needs a reason'
);
select throws_ok(
  $$ select public.cancel_inspection((select id from fixture), repeat('a', 301)) $$, 'P0001', 'cancel_reason_too_long',
  'A cancellation has at most 300 characters'
);
select lives_ok(
  $$ select public.cancel_inspection((select id from fixture), 'Neterminată') $$, 'An admin cancels an abandoned inspection'
);
select results_eq(
  $$ select status, code, inspector from pg_temp.visit() $$, $$ values ('cancelled'::text, 'abandoned'::text, null::uuid) $$,
  'It is marked as abandoned and no longer holds the inspector'
);
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select throws_ok(
  $$ select public.submit_inspection((select id from fixture), 'Ion') $$, 'P0001', 'inspection_not_found',
  'The inspector can no longer work on it'
);

select pg_temp.reset_visit(now() - interval '3 days', 'inspector_assigned', (select mihai_id from fixture));
select throws_ok(
  $$ select public.refuse_inspection_consent((select id from fixture)) $$, 'P0001', 'inspection_not_startable',
  'The agreement is refused only on the day of the visit'
);
select pg_temp.reset_visit(now(), 'in_progress', (select mihai_id from fixture));
select throws_ok(
  $$ select public.refuse_inspection_consent((select id from fixture)) $$, 'P0001', 'inspection_not_startable',
  'The agreement is not refused after the start'
);
select pg_temp.reset_visit(now(), 'inspector_assigned', (select mihai_id from fixture));
select pg_temp.sign_in((select elena_id from fixture), 'inspector');
select throws_ok(
  $$ select public.refuse_inspection_consent((select id from fixture)) $$, 'P0001', 'inspection_not_found',
  'Another inspector cannot refuse'
);
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select pg_temp.set_signature(true);
select throws_ok(
  $$ select public.refuse_inspection_consent((select id from fixture)) $$, 'P0001', 'signature_not_removed',
  'No signature file may stay behind'
);
select pg_temp.set_signature(false);
select lives_ok(
  $$ select public.refuse_inspection_consent((select id from fixture), E'Notă internă\n') $$, 'The inspector records the refusal'
);
select results_eq(
  $$ select status, code, reason from pg_temp.visit() $$, $$ values ('cancelled'::text, 'consent_refused'::text, null::text) $$,
  'The visit is cancelled and the note is not in the column the client reads'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id::text || '/signature/late.png' from fixture)) $$,
  '42501', null, 'No signature is uploaded after the refusal'
);
select pg_temp.sign_in((select ion_id from fixture), 'user');
select ok(
  (select bool_and(details = '{}') from public.inspection_history((select id from fixture))),
  'The client sees no details of the refusal'
);
select pg_temp.sign_in((select admin_id from fixture), 'admin');
select is(
  (select cancel_reason from public.admin_cancelled_inspections() where id = (select id from fixture)), 'Notă internă',
  'The admin reads the note of the inspector'
);

select pg_temp.reset_visit(now() - interval '3 days', 'completed', (select mihai_id from fixture));
select pg_temp.sign_in((select mihai_id from fixture), 'inspector');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id::text || '/question/new.webp' from fixture)) $$,
  'An active inspector uploads to an open request'
);
select pg_temp.set_inspector(false, 'inspector');
select throws_ok(
  $$ select public.resubmit_inspection((select id from fixture)) $$, '42501', 'forbidden',
  'A blocked inspector cannot write with an old session'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('inspection-media', (select id::text || '/question/late.webp' from fixture)) $$,
  '42501', null, 'A blocked inspector uploads nothing with an old session'
);
select pg_temp.set_inspector(true, 'user');
select throws_ok(
  $$ select public.resubmit_inspection((select id from fixture)) $$, '42501', 'forbidden',
  'An inspector without the role cannot write with an old session'
);
select pg_temp.set_inspector(true, 'inspector');

reset role;
select throws_ok(
  $$ select private.set_test_account((select mihai_id from fixture), true) $$, 'P0001', 'test_account_has_active_assignment',
  'An inspector with requested changes does not change groups'
);
select throws_ok(
  $$ insert into public.inspection_review_notes (inspection_id, round, body) select id, 1, E'\n\t\n' from fixture $$,
  '23514', null, 'A note made only of new lines is refused'
);
select throws_ok(
  $$ update public.inspections set cancel_code = 'other' where id = (select id from fixture) $$,
  '23514', null, 'Only a cancelled visit has a code'
);

select * from finish();
rollback;
