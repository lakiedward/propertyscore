create type public.no_access_reason as enum (
  'nobody_answers',
  'entry_refused',
  'told_cancelled',
  'nobody_can_sign',
  'wrong_address',
  'wrong_phone',
  'unsafe'
);

create type public.visit_outcome as enum (
  'no_access_client',
  'no_access_other',
  'we_missed',
  'we_cannot_come',
  'client_declined'
);

comment on type public.visit_outcome is 'What an admin decides about a visit that does not take place. Only no_access_client can count against the client.';

create table private.public_holidays (
  day date primary key
);

comment on table private.public_holidays is 'Legal public holidays in Romania (Labour Code, art. 139), used for deadlines in working days. Add the next year before the last one listed ends.';

alter table private.public_holidays enable row level security;
revoke all on private.public_holidays from public, anon, authenticated;

insert into private.public_holidays (day) values
  ('2026-12-25'), ('2026-12-26'),
  ('2027-01-01'), ('2027-01-02'), ('2027-01-06'), ('2027-01-07'), ('2027-01-24'), ('2027-04-30'), ('2027-05-01'),
  ('2027-05-02'), ('2027-05-03'), ('2027-06-01'), ('2027-06-20'), ('2027-06-21'), ('2027-08-15'), ('2027-11-30'),
  ('2027-12-01'), ('2027-12-25'), ('2027-12-26'),
  ('2028-01-01'), ('2028-01-02'), ('2028-01-06'), ('2028-01-07'), ('2028-01-24'), ('2028-04-14'), ('2028-04-16'),
  ('2028-04-17'), ('2028-05-01'), ('2028-06-01'), ('2028-06-04'), ('2028-06-05'), ('2028-08-15'), ('2028-11-30'),
  ('2028-12-01'), ('2028-12-25'), ('2028-12-26');

create table private.inspection_access_reports (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  inspector_id uuid references auth.users (id) on delete set null,
  visit_starts_at timestamptz not null,
  arrival_recorded_at timestamptz,
  arrived_at timestamptz,
  call_times timestamptz[] not null default '{}' check (cardinality(call_times) <= 20),
  reason public.no_access_reason,
  told_by text check (told_by in ('client', 'other')),
  note text check (char_length(note) between 1 and 300),
  reported_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  superseded_at timestamptz,
  constraint inspection_access_reports_reported_check
    check (reported_at is null or (reason is not null and arrived_at is not null)),
  constraint inspection_access_reports_told_by_reason_check
    check ((reason is not distinct from 'told_cancelled') = (told_by is not null))
);

comment on table private.inspection_access_reports is 'What an inspector records at the door: arrival, calls and, when there is no access, the reason. One row per inspector and visit time; reported_at is set only while the mark stands. Read and written only through RPCs.';
comment on column private.inspection_access_reports.arrival_recorded_at is 'Server time when the inspector said they arrived. arrived_at is the time they declare, which they may correct.';

comment on column private.inspection_access_reports.superseded_at is 'Set when the visit moves to another time. The row stays as history and no longer applies, even if the visit returns to the same time.';

create unique index inspection_access_reports_current_idx
  on private.inspection_access_reports (inspection_id, inspector_id, visit_starts_at) where superseded_at is null;
create index inspection_access_reports_inspector_id_idx on private.inspection_access_reports (inspector_id);

create trigger inspection_access_reports_set_updated_at
  before update on private.inspection_access_reports
  for each row execute function private.set_updated_at();

alter table private.inspection_access_reports enable row level security;
revoke all on private.inspection_access_reports from public, anon, authenticated;

create table private.inspection_visit_outcomes (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  visit_starts_at timestamptz not null,
  inspector_id uuid references auth.users (id) on delete set null,
  access_report_id uuid references private.inspection_access_reports (id) on delete set null,
  outcome public.visit_outcome not null,
  is_counted boolean not null default false,
  reason text check (char_length(reason) between 1 and 300),
  late_call_at timestamptz,
  late_agreed_start timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  informed_at timestamptz,
  informed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  superseded_at timestamptz,
  constraint inspection_visit_outcomes_counted_check check (not is_counted or outcome = 'no_access_client')
);

comment on table private.inspection_visit_outcomes is 'The decisions of an admin about visits that did not take place, one in force for each booking. Corrections change the row and leave an event. is_counted says the visit counts as no access because of the client. informed_at is when the client opened the message or was told by phone; informed_by is then the client or the admin.';

comment on column private.inspection_visit_outcomes.superseded_at is 'Set when the visit moves to another time. The decision keeps counting and can be corrected, but no longer describes the booking, even if it returns to the same time.';

create unique index inspection_visit_outcomes_current_idx
  on private.inspection_visit_outcomes (inspection_id) where superseded_at is null;
create index inspection_visit_outcomes_inspection_id_idx on private.inspection_visit_outcomes (inspection_id);
create index inspection_visit_outcomes_inspector_id_idx on private.inspection_visit_outcomes (inspector_id);
create index inspection_visit_outcomes_access_report_id_idx on private.inspection_visit_outcomes (access_report_id);
create index inspection_visit_outcomes_decided_by_idx on private.inspection_visit_outcomes (decided_by);
create index inspection_visit_outcomes_informed_by_idx on private.inspection_visit_outcomes (informed_by);

create trigger inspection_visit_outcomes_set_updated_at
  before update on private.inspection_visit_outcomes
  for each row execute function private.set_updated_at();

alter table private.inspection_visit_outcomes enable row level security;
revoke all on private.inspection_visit_outcomes from public, anon, authenticated;

create function private.access_wait()
returns interval
language sql
immutable
set search_path = ''
as $$
  select interval '15 minutes';
$$;

create function private.reply_deadline(p_informed_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (days.day::date + time '23:59:59') at time zone 'Europe/Bucharest'
  from generate_series(
    (p_informed_at at time zone 'Europe/Bucharest')::date + 1,
    (p_informed_at at time zone 'Europe/Bucharest')::date + 30,
    interval '1 day'
  ) as days (day)
  where extract(isodow from days.day) < 6
    and not exists (select 1 from private.public_holidays where public_holidays.day = days.day::date)
  order by days.day
  offset 2
  limit 1;
$$;

comment on function private.reply_deadline(timestamptz) is 'The end of the third working day after the day the client was informed, Romanian time.';

create function private.standing_access_report(p_inspection public.inspections)
returns private.inspection_access_reports
language sql
stable
set search_path = ''
as $$
  select reports
  from private.inspection_access_reports as reports
  where reports.inspection_id = p_inspection.id
    and reports.visit_starts_at = p_inspection.starts_at
    and reports.superseded_at is null
    and reports.reported_at is not null
  order by reports.reported_at desc
  limit 1;
$$;

create function private.previous_no_access(p_inspection public.inspections, p_visit_starts_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select outcomes.visit_starts_at
  from private.inspection_visit_outcomes as outcomes
  join public.inspections on inspections.id = outcomes.inspection_id
  where inspections.requested_by = p_inspection.requested_by
    and outcomes.is_counted
    and outcomes.visit_starts_at < p_visit_starts_at
    and outcomes.visit_starts_at > p_visit_starts_at - interval '12 months'
  order by outcomes.visit_starts_at desc
  limit 1;
$$;

comment on function private.previous_no_access(public.inspections, timestamptz) is 'The last earlier visit of the same client that counted as no access, in the 12 months before this one.';

create function private.was_warned_before(p_inspection public.inspections, p_visit_starts_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from private.inspection_visit_outcomes as outcomes
    join public.inspections on inspections.id = outcomes.inspection_id
    where inspections.requested_by = p_inspection.requested_by
      and outcomes.is_counted
      and outcomes.visit_starts_at < p_visit_starts_at
      and outcomes.visit_starts_at > p_visit_starts_at - interval '12 months'
      and outcomes.informed_at <= p_visit_starts_at - interval '24 hours'
  );
$$;

comment on function private.was_warned_before(public.inspections, timestamptz) is 'Whether the client learned about an earlier counted visit at least 24 hours before this one.';

create function private.has_unwarned_later_count(
  p_inspection public.inspections,
  p_visit_starts_at timestamptz,
  p_outcome_id uuid
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from private.inspection_visit_outcomes as outcomes
    join public.inspections on inspections.id = outcomes.inspection_id
    where inspections.requested_by = p_inspection.requested_by
      and outcomes.is_counted
      and outcomes.id is distinct from p_outcome_id
      and outcomes.visit_starts_at >= p_visit_starts_at
      and outcomes.visit_starts_at < p_visit_starts_at + interval '12 months'
      and not private.was_warned_before(inspections, outcomes.visit_starts_at)
  );
$$;

comment on function private.has_unwarned_later_count(public.inspections, timestamptz, uuid) is 'Whether a later visit already counts although the client had not been warned before it. Then an earlier one, decided or corrected afterwards, cannot count as well.';

create function private.counts_as_no_access(
  p_outcome_id uuid,
  p_inspection public.inspections,
  p_visit_starts_at timestamptz,
  p_outcome public.visit_outcome,
  p_report private.inspection_access_reports,
  p_late_call_at timestamptz,
  p_late_agreed_start timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    p_outcome = 'no_access_client'
    and p_report.reported_at is not null
    and p_report.reason <> 'unsafe'
    and (
      p_report.arrived_at <= p_visit_starts_at + private.access_wait()
      or (p_late_call_at is not null and p_report.arrived_at <= p_late_agreed_start + private.access_wait())
    )
    and (
      private.previous_no_access(p_inspection, p_visit_starts_at) is null
      or private.was_warned_before(p_inspection, p_visit_starts_at)
    )
    and not private.has_unwarned_later_count(p_inspection, p_visit_starts_at, p_outcome_id),
    false
  );
$$;

comment on function private.counts_as_no_access(uuid, public.inspections, timestamptz, public.visit_outcome, private.inspection_access_reports, timestamptz, timestamptz) is 'A visit counts only when the inspector marked it at the door, was not more than 15 minutes late unless the client accepted the later time by phone, and the client had been warned about an earlier one. In whatever order the visits are decided, two of them count only with a warning in between.';

create function private.has_same_hour_count(p_inspection public.inspections, p_visit_starts_at timestamptz, p_outcome_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from private.inspection_visit_outcomes as outcomes
    join public.inspections on inspections.id = outcomes.inspection_id
    where inspections.requested_by = p_inspection.requested_by
      and outcomes.is_counted
      and outcomes.id <> p_outcome_id
      and outcomes.visit_starts_at = p_visit_starts_at
  );
$$;

comment on function private.has_same_hour_count(public.inspections, timestamptz, uuid) is 'Whether another visit of the same client, booked at the same hour for another home, also counts.';

create function private.lock_client_visits(p_inspection_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtext('propertyscore_no_access'), hashtext(inspections.requested_by::text))
  from public.inspections
  where inspections.id = p_inspection_id;
$$;

comment on function private.lock_client_visits(uuid) is 'Lets one decision at a time about the visits of a client. Taken before the row of the inspection, because a recount also needs the rows of the other visits.';

create function private.recount_later_visits(p_inspection public.inspections, p_visit_starts_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  later record;
begin
  for later in
    select outcomes.id, outcomes.inspection_id, outcomes.visit_starts_at, outcomes.outcome
    from private.inspection_visit_outcomes as outcomes
    join public.inspections on inspections.id = outcomes.inspection_id
    where inspections.requested_by = p_inspection.requested_by
      and outcomes.is_counted
      and outcomes.visit_starts_at > p_visit_starts_at
    order by outcomes.visit_starts_at, outcomes.created_at desc, outcomes.id
  loop
    perform 1 from public.inspections where inspections.id = later.inspection_id for key share;
    if (
        private.previous_no_access(p_inspection, later.visit_starts_at) is not null
        or private.has_same_hour_count(p_inspection, later.visit_starts_at, later.id)
      )
      and not private.was_warned_before(p_inspection, later.visit_starts_at) then
      update private.inspection_visit_outcomes as outcomes
      set is_counted = false, informed_at = null, informed_by = null
      where outcomes.id = later.id;
      insert into public.inspection_events (inspection_id, kind, actor_id, details)
      values (
        later.inspection_id,
        'visit_corrected',
        (select auth.uid()),
        jsonb_build_object(
          'from', later.outcome, 'to', later.outcome, 'was_counted', true, 'is_counted', false, 'is_recount', true
        )
      );
    end if;
  end loop;
end;
$$;

comment on function private.recount_later_visits(public.inspections, timestamptz) is 'After an earlier visit stops counting, a later one that counted only thanks to its warning stops counting too. Of two at the same hour, the one decided first stays counted. Each change leaves an event.';

create function private.are_late_terms_valid(
  p_visit_starts_at timestamptz,
  p_late_call_at timestamptz,
  p_late_agreed_start timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when p_late_call_at is null and p_late_agreed_start is null then true
    else coalesce(
      p_late_call_at <= least(now(), p_late_agreed_start)
      and p_late_agreed_start > p_visit_starts_at
      and (p_late_agreed_start at time zone 'Europe/Bucharest')::date
        = (p_visit_starts_at at time zone 'Europe/Bucharest')::date,
      false
    )
  end;
$$;

comment on function private.are_late_terms_valid(timestamptz, timestamptz, timestamptz) is 'The call about a later arrival and the agreed time come together: a call already made, before a later time on the day of the visit.';

create function private.settle_visit(p_target public.inspections, p_outcome private.inspection_visit_outcomes)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  details jsonb := jsonb_strip_nulls(jsonb_build_object('by_admin', true, 'outcome', p_outcome.outcome, 'note', p_outcome.reason));
begin
  if p_outcome.outcome = 'client_declined' then
    perform private.close_inspection(p_target, 'client_declined', null, details);
  elsif p_outcome.is_counted and private.previous_no_access(p_target, p_outcome.visit_starts_at) is not null then
    perform private.close_inspection(p_target, 'no_access', null, details);
  else
    update public.inspections
    set status = 'awaiting_reschedule', inspector_id = null, assigned_at = null
    where inspections.id = p_target.id;
  end if;
end;
$$;

comment on function private.settle_visit(public.inspections, private.inspection_visit_outcomes) is 'Applies a decision to the current visit: cancelled when the client gave up or for a second counted no access, otherwise the client chooses another day.';

revoke execute on function private.access_wait() from public, anon, authenticated;
revoke execute on function private.reply_deadline(timestamptz) from public, anon, authenticated;
revoke execute on function private.standing_access_report(public.inspections) from public, anon, authenticated;
revoke execute on function private.previous_no_access(public.inspections, timestamptz) from public, anon, authenticated;
revoke execute on function private.was_warned_before(public.inspections, timestamptz) from public, anon, authenticated;
revoke execute on function private.counts_as_no_access(uuid, public.inspections, timestamptz, public.visit_outcome, private.inspection_access_reports, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function private.has_unwarned_later_count(public.inspections, timestamptz, uuid) from public, anon, authenticated;
revoke execute on function private.has_same_hour_count(public.inspections, timestamptz, uuid) from public, anon, authenticated;
revoke execute on function private.lock_client_visits(uuid) from public, anon, authenticated;
revoke execute on function private.recount_later_visits(public.inspections, timestamptz) from public, anon, authenticated;
revoke execute on function private.are_late_terms_valid(timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function private.settle_visit(public.inspections, private.inspection_visit_outcomes) from public, anon, authenticated;

create function public.record_inspection_arrival(p_inspection_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  recorded timestamptz;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if not private.is_inspection_startable(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_startable';
  end if;
  insert into private.inspection_access_reports as reports (
    inspection_id, inspector_id, visit_starts_at, arrival_recorded_at, arrived_at
  )
  values (target.id, target.inspector_id, target.starts_at, now(), now())
  on conflict (inspection_id, inspector_id, visit_starts_at) where superseded_at is null do update
  set
    arrival_recorded_at = coalesce(reports.arrival_recorded_at, excluded.arrival_recorded_at),
    arrived_at = coalesce(reports.arrived_at, excluded.arrived_at)
  returning arrival_recorded_at into recorded;
  return recorded;
end;
$$;

comment on function public.record_inspection_arrival(uuid) is 'The assigned inspector says they arrived. The first server time is kept and returned.';

create function public.record_inspection_call(p_inspection_id uuid)
returns timestamptz[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  calls timestamptz[];
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if not private.is_inspection_startable(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_startable';
  end if;
  insert into private.inspection_access_reports as reports (inspection_id, inspector_id, visit_starts_at, call_times)
  values (target.id, target.inspector_id, target.starts_at, array[now()])
  on conflict (inspection_id, inspector_id, visit_starts_at) where superseded_at is null do update
  set call_times = case
    when cardinality(reports.call_times) < 20 then reports.call_times || now()
    else reports.call_times
  end
  returning call_times into calls;
  return calls;
end;
$$;

comment on function public.record_inspection_call(uuid) is 'The assigned inspector says they have just called. Returns every call recorded for this visit, at most 20.';

create function public.report_no_access(
  p_inspection_id uuid,
  p_reason public.no_access_reason,
  p_arrived_at timestamptz default null,
  p_call_times timestamptz[] default '{}',
  p_told_by text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  note text := private.trim_text(p_note);
  target public.inspections;
  report private.inspection_access_reports;
  arrived timestamptz;
  calls timestamptz[];
  visit_day date;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if not private.is_inspection_startable(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_startable';
  end if;
  select * into report from private.inspection_access_reports as reports
  where reports.inspection_id = target.id
    and reports.inspector_id = target.inspector_id
    and reports.visit_starts_at = target.starts_at
    and reports.superseded_at is null;
  if report.reported_at is not null then
    return report.id;
  end if;

  if char_length(note) > 300 then
    raise exception using errcode = 'P0001', message = 'cancel_reason_too_long';
  end if;
  visit_day := (target.starts_at at time zone 'Europe/Bucharest')::date;
  arrived := coalesce(p_arrived_at, report.arrived_at);
  if arrived > now() then
    arrived := now();
  end if;
  select coalesce(array_agg(distinct least(moments.moment, now()) order by least(moments.moment, now())), '{}') into calls
  from unnest(coalesce(report.call_times, '{}') || coalesce(p_call_times, '{}')) as moments (moment)
  where moments.moment is not null;
  if p_reason is null
    or arrived is null
    or (arrived at time zone 'Europe/Bucharest')::date <> visit_day
    or cardinality(calls) > 20
    or exists (
      select 1 from unnest(calls) as moments (moment)
      where (moments.moment at time zone 'Europe/Bucharest')::date <> visit_day
    )
    or (p_reason = 'told_cancelled') <> (coalesce(p_told_by, '') in ('client', 'other')) then
    raise exception using errcode = 'P0001', message = 'access_report_invalid';
  end if;
  if p_reason not in ('entry_refused', 'told_cancelled', 'unsafe')
    and now() < greatest(target.starts_at, arrived) + private.access_wait() then
    raise exception using errcode = 'P0001', message = 'access_wait_not_over';
  end if;

  insert into private.inspection_access_reports as reports (
    inspection_id, inspector_id, visit_starts_at, arrived_at, call_times, reason, told_by, note, reported_at
  )
  values (
    target.id, target.inspector_id, target.starts_at, arrived, calls, p_reason,
    case when p_reason = 'told_cancelled' then p_told_by end, note, now()
  )
  on conflict (inspection_id, inspector_id, visit_starts_at) where superseded_at is null do update
  set
    arrived_at = excluded.arrived_at,
    call_times = excluded.call_times,
    reason = excluded.reason,
    told_by = excluded.told_by,
    note = excluded.note,
    reported_at = excluded.reported_at
  returning * into report;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (target.id, 'access_reported', (select auth.uid()), jsonb_build_object('reason', p_reason));
  return report.id;
end;
$$;

comment on function public.report_no_access(uuid, public.no_access_reason, timestamptz, timestamptz[], text, text) is 'The assigned inspector marks a visit without access, on its day. Nobody answers, nobody can sign, a wrong address and a wrong phone need 15 minutes of waiting from the start or the arrival. Sending it again returns the standing mark. Nothing changes for the client until an admin decides.';

create function private.clear_access_report(
  p_report private.inspection_access_reports,
  p_kind public.inspection_event_kind,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_report.reported_at is null then
    raise exception using errcode = 'P0001', message = 'access_report_missing';
  end if;
  update private.inspection_access_reports
  set reported_at = null, reason = null, told_by = null, note = null
  where inspection_access_reports.id = p_report.id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    p_report.inspection_id,
    p_kind,
    (select auth.uid()),
    jsonb_strip_nulls(jsonb_build_object('reason', p_report.reason, 'reported_at', p_report.reported_at, 'note', p_note))
  );
end;
$$;

revoke execute on function private.clear_access_report(private.inspection_access_reports, public.inspection_event_kind, text) from public, anon, authenticated;

create function public.withdraw_no_access_report(p_inspection_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  report private.inspection_access_reports;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  select * into report from private.inspection_access_reports as reports
  where reports.inspection_id = target.id
    and reports.inspector_id = target.inspector_id
    and reports.visit_starts_at = target.starts_at
    and reports.superseded_at is null;
  perform private.clear_access_report(report, 'access_report_withdrawn', null);
end;
$$;

comment on function public.withdraw_no_access_report(uuid) is 'The inspector got in after all. Works until an admin decides; then the visit is no longer theirs and inspector_visit_outcome says what happened.';

create function public.dismiss_no_access_report(p_inspection_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  reason text := private.trim_text(p_reason);
  target public.inspections;
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  target := private.lock_inspection(p_inspection_id);
  if target.status not in ('scheduled', 'inspector_assigned') then
    raise exception using errcode = 'P0001', message = 'inspection_locked';
  end if;
  if char_length(reason) > 300 then
    raise exception using errcode = 'P0001', message = 'cancel_reason_too_long';
  end if;
  perform private.clear_access_report(private.standing_access_report(target), 'access_report_dismissed', reason);
end;
$$;

comment on function public.dismiss_no_access_report(uuid, text) is 'An admin removes a mark made by mistake. The visit stays where it was, to be resolved like any missed visit.';

create function public.resolve_visit(
  p_inspection_id uuid,
  p_outcome public.visit_outcome,
  p_access_reported_at timestamptz default null,
  p_reason text default null,
  p_late_call_at timestamptz default null,
  p_late_agreed_start timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  reason text := private.trim_text(p_reason);
  target public.inspections;
  report private.inspection_access_reports;
  decision private.inspection_visit_outcomes;
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  perform private.lock_client_visits(p_inspection_id);
  target := private.lock_inspection(p_inspection_id);
  if target.status not in ('scheduled', 'inspector_assigned') then
    raise exception using errcode = 'P0001', message = 'inspection_locked';
  end if;
  report := private.standing_access_report(target);
  if report.reported_at is distinct from p_access_reported_at then
    raise exception using errcode = 'P0001', message = 'access_report_changed';
  end if;
  if p_outcome is null
    or (p_outcome = 'we_cannot_come' and target.starts_at <= now())
    or not private.are_late_terms_valid(target.starts_at, p_late_call_at, p_late_agreed_start) then
    raise exception using errcode = 'P0001', message = 'visit_outcome_invalid';
  end if;
  if p_outcome <> 'we_cannot_come' and target.starts_at > now() and report.id is null then
    raise exception using errcode = 'P0001', message = 'inspection_not_missed';
  end if;
  if char_length(reason) > 300 then
    raise exception using errcode = 'P0001', message = 'cancel_reason_too_long';
  end if;

  insert into private.inspection_visit_outcomes as outcomes (
    inspection_id, visit_starts_at, inspector_id, access_report_id, outcome, is_counted, reason,
    late_call_at, late_agreed_start, decided_by
  )
  values (
    target.id, target.starts_at, private.assigned_inspector_of(target.id), report.id, p_outcome,
    private.counts_as_no_access(null, target, target.starts_at, p_outcome, report, p_late_call_at, p_late_agreed_start),
    reason, p_late_call_at, p_late_agreed_start, (select auth.uid())
  )
  returning * into decision;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    target.id,
    'visit_resolved',
    (select auth.uid()),
    jsonb_strip_nulls(jsonb_build_object(
      'outcome', decision.outcome,
      'is_counted', decision.is_counted,
      'note', decision.reason,
      'inspector_id', decision.inspector_id
    ))
  );
  perform private.settle_visit(target, decision);
end;
$$;

comment on function public.resolve_visit(uuid, public.visit_outcome, timestamptz, text, timestamptz, timestamptz) is 'An admin decides about a visit that does not take place. The client then chooses another day or gives up, except when they already gave up or for a second counted no access, which cancels the visit. The server decides whether it counts. p_access_reported_at is the mark the admin saw (null when there was none), so a mark made or withdrawn meanwhile refuses the decision. p_late_call_at and p_late_agreed_start record that the client accepted by phone a later arrival. The reason is only for admins.';

create function public.correct_visit_outcome(
  p_outcome_id uuid,
  p_outcome public.visit_outcome,
  p_reason text,
  p_late_call_at timestamptz default null,
  p_late_agreed_start timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text := private.trim_text(p_reason);
  target public.inspections;
  report private.inspection_access_reports;
  before private.inspection_visit_outcomes;
  decision private.inspection_visit_outcomes;
  is_open boolean;
  counts boolean;
  is_same boolean;
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  select * into before from private.inspection_visit_outcomes as outcomes where outcomes.id = p_outcome_id;
  perform private.lock_client_visits(before.inspection_id);
  target := private.lock_inspection(before.inspection_id);
  select * into before from private.inspection_visit_outcomes as outcomes where outcomes.id = p_outcome_id;
  select * into report from private.inspection_access_reports as reports where reports.id = before.access_report_id;
  is_open := target.status = 'awaiting_reschedule' and before.superseded_at is null;

  if clean_reason is null then
    raise exception using errcode = 'P0001', message = 'cancel_reason_required';
  end if;
  if char_length(clean_reason) > 300 then
    raise exception using errcode = 'P0001', message = 'cancel_reason_too_long';
  end if;
  if p_outcome is null
    or not private.are_late_terms_valid(before.visit_starts_at, p_late_call_at, p_late_agreed_start)
    or (p_outcome = 'client_declined' and not is_open)
    or (p_outcome = 'we_cannot_come' and before.visit_starts_at <= before.created_at)
    or (p_outcome in ('no_access_client', 'no_access_other', 'we_missed') and before.visit_starts_at > before.created_at and report.id is null) then
    raise exception using errcode = 'P0001', message = 'visit_outcome_invalid';
  end if;

  counts := private.counts_as_no_access(
    before.id, target, before.visit_starts_at, p_outcome, report, p_late_call_at, p_late_agreed_start
  );
  is_same := p_outcome = before.outcome and counts = before.is_counted;

  update private.inspection_visit_outcomes as outcomes
  set
    outcome = p_outcome,
    is_counted = counts,
    reason = clean_reason,
    late_call_at = p_late_call_at,
    late_agreed_start = p_late_agreed_start,
    decided_by = (select auth.uid()),
    informed_at = case when is_same then before.informed_at end,
    informed_by = case when is_same then before.informed_by end
  where outcomes.id = before.id
  returning * into decision;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    target.id,
    'visit_corrected',
    (select auth.uid()),
    jsonb_strip_nulls(jsonb_build_object(
      'from', before.outcome,
      'to', decision.outcome,
      'was_counted', before.is_counted,
      'is_counted', decision.is_counted,
      'previous_note', before.reason,
      'note', decision.reason
    ))
  );
  if before.is_counted and not decision.is_counted then
    perform private.recount_later_visits(target, before.visit_starts_at);
  end if;
  if is_open then
    perform private.settle_visit(target, decision);
  end if;
end;
$$;

comment on function public.correct_visit_outcome(uuid, public.visit_outcome, text, timestamptz, timestamptz) is 'An admin changes an earlier decision, with a reason; both versions stay in the history. When the outcome or the counting changes, the client has to be informed again and a warning given for the old decision no longer counts; correcting only the reason keeps it. A cancelled visit is never opened again.';

create function private.inform_client(p_outcome private.inspection_visit_outcomes, p_is_by_phone boolean)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_outcome.informed_at is null then
    update private.inspection_visit_outcomes as outcomes
    set informed_at = now(), informed_by = (select auth.uid())
    where outcomes.id = p_outcome.id;
    insert into public.inspection_events (inspection_id, kind, actor_id, details)
    values (
      p_outcome.inspection_id, 'client_informed', (select auth.uid()), jsonb_build_object('by_phone', p_is_by_phone)
    );
  end if;
  return private.reply_deadline(coalesce(p_outcome.informed_at, now()));
end;
$$;

revoke execute on function private.inform_client(private.inspection_visit_outcomes, boolean) from public, anon, authenticated;

create function public.open_visit_notice(p_inspection_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  decision private.inspection_visit_outcomes;
begin
  select * into target from public.inspections where inspections.id = p_inspection_id for update;
  if target.id is null or target.requested_by is distinct from (select auth.uid()) then
    raise exception using errcode = 'P0001', message = 'inspection_not_found';
  end if;
  select * into decision from private.inspection_visit_outcomes as outcomes
  where outcomes.inspection_id = target.id and outcomes.superseded_at is null;
  if decision.id is null or target.status not in ('awaiting_reschedule', 'cancelled') then
    return null;
  end if;
  return private.inform_client(decision, false);
end;
$$;

comment on function public.open_visit_notice(uuid) is 'The client opened the message about a visit that did not take place. The first time starts the deadline, which is returned.';

create function public.record_client_call(p_outcome_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  decision private.inspection_visit_outcomes;
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  perform private.lock_inspection((
    select outcomes.inspection_id from private.inspection_visit_outcomes as outcomes where outcomes.id = p_outcome_id
  ));
  select * into decision from private.inspection_visit_outcomes as outcomes where outcomes.id = p_outcome_id;
  return private.inform_client(decision, true);
end;
$$;

comment on function public.record_client_call(uuid) is 'An admin notes that the client was told by phone. The deadline runs from the first time the client was informed.';

create or replace function private.assigned_inspector_of(p_inspection_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    inspections.inspector_id,
    (
      select case
        when events.kind = 'rescheduled' then null
        else coalesce(events.details ->> 'inspector_id', events.details ->> 'previous_inspector_id')::uuid
      end
      from public.inspection_events as events
      where events.inspection_id = inspections.id
        and (
          (events.kind = 'assigned' and events.details ? 'inspector_id')
          or (events.kind = 'unassigned' and events.details ? 'inspector_id')
          or (events.kind = 'visit_resolved' and events.details ? 'inspector_id')
          or (events.kind = 'cancelled' and events.details ->> 'previous_inspector_id' is not null)
          or (events.kind = 'rescheduled' and events.details ->> 'kept_inspector' = 'false')
        )
      order by events.created_at desc, events.id desc
      limit 1
    )
  )
  from public.inspections
  where inspections.id = p_inspection_id;
$$;

create or replace function private.is_late_cancellation(p_inspection public.inspections)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_inspection.status = 'cancelled'
    and p_inspection.started_at is null
    and p_inspection.cancel_code is distinct from 'consent_refused'
    and not exists (
      select 1 from private.inspection_visit_outcomes as outcomes
      where outcomes.inspection_id = p_inspection.id and outcomes.superseded_at is null
    )
    and (
      p_inspection.starts_at - p_inspection.cancelled_at < interval '24 hours'
      or (p_inspection.cancelled_at at time zone 'Europe/Bucharest')::date
        = (p_inspection.starts_at at time zone 'Europe/Bucharest')::date
    )
    and (now() at time zone 'Europe/Bucharest')::date <= (p_inspection.starts_at at time zone 'Europe/Bucharest')::date;
$$;

create or replace function public.inspector_cancelled_visits()
returns table (
  id uuid,
  number integer,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_name text,
  is_cancelled_by_client boolean,
  cancelled_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    inspections.id,
    inspections.number,
    inspections.starts_at,
    inspections.ends_at,
    properties.address_text,
    cities.name,
    inspections.cancel_code is not distinct from 'client_cancelled',
    inspections.cancelled_at
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  where private.has_role('inspector')
    and private.is_active_inspector((select auth.uid()))
    and inspections.status = 'cancelled'
    and inspections.starts_at > now() - interval '25 hours'
    and private.is_late_cancellation(inspections)
    and private.assigned_inspector_of(inspections.id) = (select auth.uid())
  union all
  select
    inspections.id,
    inspections.number,
    outcomes.visit_starts_at,
    outcomes.visit_starts_at + interval '2 hours',
    properties.address_text,
    cities.name,
    false,
    outcomes.created_at
  from private.inspection_visit_outcomes as outcomes
  join public.inspections on inspections.id = outcomes.inspection_id
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  where private.has_role('inspector')
    and private.is_active_inspector((select auth.uid()))
    and outcomes.inspector_id = (select auth.uid())
    and outcomes.outcome = 'we_cannot_come'
    and not (
      outcomes.superseded_at is not null
      and inspections.starts_at = outcomes.visit_starts_at
      and private.assigned_inspector_of(inspections.id) is not distinct from (select auth.uid())
    )
    and not exists (
      select 1 from private.inspection_visit_outcomes as newer
      where newer.inspection_id = outcomes.inspection_id
        and newer.visit_starts_at = outcomes.visit_starts_at
        and newer.inspector_id = outcomes.inspector_id
        and newer.created_at > outcomes.created_at
    )
    and (
      outcomes.visit_starts_at - outcomes.created_at < interval '24 hours'
      or (outcomes.created_at at time zone 'Europe/Bucharest')::date
        = (outcomes.visit_starts_at at time zone 'Europe/Bucharest')::date
    )
    and (now() at time zone 'Europe/Bucharest')::date
      <= (outcomes.visit_starts_at at time zone 'Europe/Bucharest')::date
  order by 3;
$$;

create or replace function public.inspector_visit_outcome(p_inspection_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when inspections.inspector_id = (select auth.uid()) and inspections.status <> 'cancelled' then 'assigned'
    when inspections.status in ('awaiting_reschedule', 'cancelled')
      and exists (
        select 1 from private.inspection_visit_outcomes as outcomes
        where outcomes.inspection_id = inspections.id
          and outcomes.superseded_at is null
          and outcomes.inspector_id = (select auth.uid())
      ) then 'closed_by_office'
    when inspections.status = 'cancelled' and private.assigned_inspector_of(inspections.id) = (select auth.uid()) then
      case inspections.cancel_code
        when 'client_cancelled' then 'cancelled_by_client'
        when 'consent_refused' then 'consent_refused'
        else 'closed_by_office'
      end
    else 'no_longer_assigned'
  end
  from public.inspections
  where inspections.id = p_inspection_id
    and private.has_role('inspector')
    and private.is_active_inspector((select auth.uid()))
    and (
      inspections.inspector_id = (select auth.uid())
      or exists (
        select 1 from public.inspection_events as events
        where events.inspection_id = inspections.id
          and (select auth.uid())::text in (events.details ->> 'inspector_id', events.details ->> 'previous_inspector_id')
      )
    );
$$;

create or replace function private.client_reschedule_block(p_inspection public.inspections)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_inspection.status = 'awaiting_reschedule' then null
    when p_inspection.status not in ('scheduled', 'inspector_assigned') or p_inspection.starts_at <= now() then 'inspection_locked'
    when p_inspection.client_moved_at is not null then 'reschedule_already_used'
    when p_inspection.starts_at - now() < private.client_reschedule_notice() then 'reschedule_too_late'
  end;
$$;

create or replace function private.move_inspection(p_target public.inspections, p_starts_at timestamptz, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  city uuid;
  slot record;
  keeps_inspector boolean;
begin
  if not private.is_bookable_start(p_starts_at) then
    raise exception using errcode = 'P0001', message = 'slot_taken';
  end if;

  select properties.city_id into city from public.properties where properties.id = p_target.property_id;
  perform private.lock_city_schedule(city);

  keeps_inspector := p_target.inspector_id is not null and private.inspector_is_free(
    p_target.inspector_id, p_starts_at, p_starts_at + interval '2 hours', p_target.id
  );

  if not keeps_inspector then
    select * into slot from private.inspection_slot_counts(city, p_starts_at, p_target.id);
    if slot.free < 1 then
      raise exception using errcode = 'P0001', message = 'slot_taken';
    end if;
  end if;

  update public.inspections
  set
    starts_at = p_starts_at,
    ends_at = p_starts_at + interval '2 hours',
    inspector_id = case when keeps_inspector then p_target.inspector_id end,
    status = case when keeps_inspector then 'inspector_assigned' else 'scheduled' end::public.inspection_status,
    assigned_at = case when keeps_inspector then p_target.assigned_at end
  where inspections.id = p_target.id;

  update private.inspection_access_reports set superseded_at = now()
  where inspection_access_reports.inspection_id = p_target.id and inspection_access_reports.superseded_at is null;
  update private.inspection_visit_outcomes set superseded_at = now()
  where inspection_visit_outcomes.inspection_id = p_target.id and inspection_visit_outcomes.superseded_at is null;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    p_target.id,
    'rescheduled',
    (select auth.uid()),
    p_details || jsonb_build_object('from', p_target.starts_at, 'to', p_starts_at, 'kept_inspector', keeps_inspector)
  );
end;
$$;

create or replace function public.reschedule_inspection(
  p_inspection_id uuid,
  p_starts_at timestamptz,
  p_as_admin boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  is_admin boolean := private.has_role('admin');
  moves_as_admin boolean;
  block text;
  target public.inspections;
begin
  if exists (select 1 from private.user_blocks where user_blocks.user_id = caller) then
    raise exception using errcode = 'P0001', message = 'user_blocked';
  end if;
  target := private.lock_inspection(p_inspection_id);
  if caller is null or (target.requested_by <> caller and not is_admin) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  moves_as_admin := is_admin and (target.requested_by <> caller or coalesce(p_as_admin, false));

  if moves_as_admin then
    if target.status not in ('scheduled', 'inspector_assigned', 'awaiting_reschedule') then
      raise exception using errcode = 'P0001', message = 'inspection_locked';
    end if;
  else
    block := private.client_reschedule_block(target);
    if block is not null then
      raise exception using errcode = 'P0001', message = block;
    end if;
  end if;
  if p_starts_at = target.starts_at and not (moves_as_admin and target.status = 'awaiting_reschedule') then
    raise exception using errcode = 'P0001', message = 'slot_taken';
  end if;

  perform private.move_inspection(target, p_starts_at, jsonb_build_object(
    'by_admin', moves_as_admin, 'after_missed_visit', target.status = 'awaiting_reschedule'
  ));

  if not moves_as_admin and target.status <> 'awaiting_reschedule' then
    update public.inspections set client_moved_at = now() where inspections.id = target.id;
  end if;
end;
$$;

create or replace function public.cancel_inspection(p_inspection_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  is_admin boolean := private.has_role('admin');
  reason text := private.trim_text(p_reason);
  target public.inspections;
  code public.inspection_cancel_code;
begin
  target := private.lock_inspection(p_inspection_id);
  if caller is null or (target.requested_by <> caller and not is_admin) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  if not (
    (target.status in ('scheduled', 'inspector_assigned') and (target.starts_at > now() or is_admin))
    or target.status = 'awaiting_reschedule'
    or (target.status = 'in_progress' and is_admin)
  ) then
    raise exception using errcode = 'P0001', message = 'inspection_locked';
  end if;
  code := case
    when target.status = 'in_progress' then 'abandoned'
    when target.requested_by = caller then 'client_cancelled'
    when target.status = 'awaiting_reschedule' and exists (
      select 1 from private.inspection_visit_outcomes as outcomes
      where outcomes.inspection_id = target.id
        and outcomes.superseded_at is null
        and now() > private.reply_deadline(outcomes.informed_at)
    ) then 'no_answer'
    else 'cancelled_by_admin'
  end::public.inspection_cancel_code;
  if reason is null and code in ('abandoned', 'cancelled_by_admin') then
    raise exception using errcode = 'P0001', message = 'cancel_reason_required';
  end if;

  perform private.close_inspection(
    target,
    code,
    reason,
    jsonb_build_object('by_admin', target.requested_by <> caller)
  );
end;
$$;

create or replace function public.block_user(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  clean_reason text := nullif(btrim(p_reason), '');
  booking record;
begin
  if caller is null or not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  perform private.require_same_account_scope(p_user_id);
  if p_user_id = caller then
    raise exception using errcode = 'P0001', message = 'cannot_block_self';
  end if;
  if exists (
    select 1 from public.user_roles where user_id = p_user_id and role = 'admin'
  ) then
    raise exception using errcode = 'P0001', message = 'cannot_block_admin';
  end if;
  if clean_reason is null or char_length(clean_reason) > 300 then
    raise exception using errcode = 'P0001', message = 'block_reason_invalid';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception using errcode = 'P0001', message = 'user_not_found';
  end if;

  insert into private.user_blocks (user_id, reason, blocked_by)
  values (p_user_id, clean_reason, caller)
  on conflict (user_id) do update
  set reason = excluded.reason, blocked_by = excluded.blocked_by, blocked_at = now(), updated_at = now();

  update auth.users
  set banned_until = now() + interval '100 years'
  where id = p_user_id;

  delete from auth.sessions where user_id = p_user_id;

  perform set_config('app.account_block_switch', 'on', true);
  update public.listings
  set status = 'suspended'
  where owner_id = p_user_id and status = 'approved' and revision_of is null;
  perform set_config('app.account_block_switch', 'off', true);

  for booking in
    select inspections.id, inspections.inspector_id, properties.city_id
    from public.inspections
    join public.properties on properties.id = inspections.property_id
    where inspections.requested_by = p_user_id
      and (
        (inspections.status in ('scheduled', 'inspector_assigned') and inspections.starts_at > now())
        or inspections.status = 'awaiting_reschedule'
      )
  loop
    perform private.lock_city_schedule(booking.city_id);
    update public.inspections
    set
      status = 'cancelled',
      inspector_id = null,
      cancelled_at = now(),
      cancelled_by = caller,
      cancel_reason = 'Cont blocat',
      cancel_code = 'account_blocked'
    where id = booking.id;
    insert into public.inspection_events (inspection_id, kind, actor_id, details)
    values (booking.id, 'cancelled', caller, jsonb_build_object('reason', 'account_blocked', 'previous_inspector_id', booking.inspector_id));
  end loop;

  perform 1 from public.inspector_profiles where user_id = p_user_id for update;

  perform private.release_inspector_visits(p_user_id, 'inspector_blocked');

  update public.inspector_profiles set is_active = false where user_id = p_user_id;
end;
$$;

create or replace function public.refuse_inspection_consent(p_inspection_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  note text := private.trim_text(p_note);
  target public.inspections;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if not private.is_inspection_startable(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_startable';
  end if;
  if exists (
    select 1 from private.inspection_access_reports as reports
    where reports.inspection_id = target.id
      and reports.inspector_id = target.inspector_id
      and reports.visit_starts_at = target.starts_at
      and reports.superseded_at is null
      and reports.reported_at is not null
  ) then
    raise exception using errcode = 'P0001', message = 'access_report_active';
  end if;
  if char_length(note) > 300 then
    raise exception using errcode = 'P0001', message = 'cancel_reason_too_long';
  end if;
  if exists (
    select 1 from storage.objects
    where objects.bucket_id = 'inspection-media'
      and objects.name like p_inspection_id::text || '/signature/%'
  ) then
    raise exception using errcode = 'P0001', message = 'signature_not_removed';
  end if;

  perform private.close_inspection(
    target, 'consent_refused', null, jsonb_strip_nulls(jsonb_build_object('note', note))
  );
end;
$$;

drop function public.start_inspection(uuid, text, text, text, uuid[], double precision, double precision);

create function public.start_inspection(
  p_inspection_id uuid,
  p_signer_name text,
  p_language text,
  p_signature_path text,
  p_accepted_section_ids uuid[],
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_client_agreed_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  form_id uuid;
  consent_id uuid;
begin
  target := private.lock_assigned_inspection(p_inspection_id);

  if not private.is_inspection_startable(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_startable';
  end if;
  if exists (
    select 1 from private.inspection_access_reports as reports
    where reports.inspection_id = target.id
      and reports.inspector_id = target.inspector_id
      and reports.visit_starts_at = target.starts_at
      and reports.superseded_at is null
      and reports.reported_at is not null
  ) then
    raise exception using errcode = 'P0001', message = 'access_report_active';
  end if;
  if now() < target.starts_at and (p_client_agreed_at is null or p_client_agreed_at not between now() - interval '24 hours' and now()) then
    raise exception using errcode = 'P0001', message = 'early_start_not_agreed';
  end if;

  select id into form_id from public.inspection_form_versions where status = 'published';
  select id into consent_id from public.consent_versions where status = 'published';
  if form_id is null or consent_id is null then
    raise exception using errcode = 'P0001', message = 'form_not_published';
  end if;

  if coalesce(p_language, '') not in ('ro', 'en')
    or char_length(btrim(coalesce(p_signer_name, ''))) not between 1 and 120
    or (
      select coalesce(array_agg(id order by id), '{}') from public.consent_sections
      where consent_version_id = consent_id
    ) is distinct from (
      select coalesce(array_agg(distinct id order by id), '{}') from unnest(p_accepted_section_ids) as id
    ) then
    raise exception using errcode = 'P0001', message = 'consent_incomplete';
  end if;

  if p_signature_path is null
    or p_signature_path not like p_inspection_id::text || '/signature/%'
    or not exists (
      select 1 from storage.objects
      where objects.bucket_id = 'inspection-media' and objects.name = p_signature_path
    ) then
    raise exception using errcode = 'P0001', message = 'signature_missing';
  end if;

  insert into public.inspection_consents (
    inspection_id, consent_version_id, language, signer_name, signature_path, sections_snapshot,
    latitude, longitude, created_by
  )
  select
    p_inspection_id,
    consent_id,
    p_language,
    btrim(p_signer_name),
    p_signature_path,
    jsonb_agg(
      jsonb_build_object(
        'title', case when p_language = 'en' then sections.title_en else sections.title_ro end,
        'text', case when p_language = 'en' then sections.text_en else sections.text_ro end,
        'check', case when p_language = 'en' then sections.check_en else sections.check_ro end,
        'accepted', true
      )
      order by sections.position
    ),
    p_latitude,
    p_longitude,
    (select auth.uid())
  from public.consent_sections as sections
  where sections.consent_version_id = consent_id;

  update public.inspections
  set status = 'in_progress',
    form_version_id = form_id,
    consent_version_id = consent_id,
    started_at = now()
  where id = p_inspection_id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    p_inspection_id,
    'started',
    (select auth.uid()),
    jsonb_strip_nulls(jsonb_build_object(
      'consent_version_id', consent_id,
      'language', p_language,
      'client_agreed_at', case when now() < target.starts_at then p_client_agreed_at end
    ))
  );
end;
$$;

comment on function public.start_inspection(uuid, text, text, text, uuid[], double precision, double precision, timestamptz) is 'The assigned inspector starts the visit, on its day, from 60 minutes before. Before the booked time the client must have agreed by phone: p_client_agreed_at is the time of that call and stays in the event.';

revoke execute on function public.start_inspection(uuid, text, text, text, uuid[], double precision, double precision, timestamptz) from public, anon;
grant execute on function public.start_inspection(uuid, text, text, text, uuid[], double precision, double precision, timestamptz) to authenticated;

drop function public.inspector_agenda(timestamptz, timestamptz);

create function public.inspector_agenda(p_from timestamptz, p_to timestamptz)
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_name text,
  latitude double precision,
  longitude double precision,
  property_type public.listing_property_type,
  area_m2 numeric,
  floor smallint,
  building_floors smallint,
  year_built smallint,
  access_name text,
  access_phone text,
  access_tags text[],
  access_notes text,
  answered_count integer,
  question_count integer,
  submitted_at timestamptz,
  review_status public.inspection_review_status,
  changes_requested_at timestamptz,
  access_reported_at timestamptz,
  access_reason public.no_access_reason
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    inspections.id,
    inspections.number,
    inspections.status,
    inspections.starts_at,
    inspections.ends_at,
    properties.address_text,
    cities.name,
    properties.latitude,
    properties.longitude,
    properties.property_type,
    properties.area_m2,
    properties.floor,
    properties.building_floors,
    properties.year_built,
    inspections.access_name,
    inspections.access_phone,
    inspections.access_tags,
    inspections.access_notes,
    (
      select count(*)::integer from public.inspection_answers
      where inspection_answers.inspection_id = inspections.id and inspection_answers.answer is not null
    ),
    (
      select count(*)::integer from public.inspection_form_questions
      where inspection_form_questions.form_version_id = coalesce(
        inspections.form_version_id,
        (select id from public.inspection_form_versions where status = 'published')
      )
    ),
    inspections.submitted_at,
    inspections.review_status,
    inspections.changes_requested_at,
    reports.reported_at,
    reports.reason
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join private.inspection_access_reports as reports
    on reports.inspection_id = inspections.id
    and reports.inspector_id = inspections.inspector_id
    and reports.visit_starts_at = inspections.starts_at
    and reports.superseded_at is null
  where inspections.inspector_id = (select auth.uid())
    and (select private.is_current_inspector())
    and inspections.status <> 'cancelled'
    and (
      (inspections.starts_at < p_to and inspections.ends_at > p_from)
      or private.accepts_inspection_work(inspections)
    )
  order by inspections.starts_at;
$$;

revoke execute on function public.inspector_agenda(timestamptz, timestamptz) from public, anon;
grant execute on function public.inspector_agenda(timestamptz, timestamptz) to authenticated;

drop function public.inspector_workspace(uuid);

create function public.inspector_workspace(p_inspection_id uuid)
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  starts_at timestamptz,
  ends_at timestamptz,
  started_at timestamptz,
  submitted_at timestamptz,
  score numeric,
  form_version_id uuid,
  consent_version_id uuid,
  address_text text,
  city_name text,
  property_type public.listing_property_type,
  area_m2 numeric,
  floor smallint,
  building_floors smallint,
  year_built smallint,
  access_name text,
  access_phone text,
  inspector_name text,
  review_status public.inspection_review_status,
  changes_requested_at timestamptz,
  approved_at timestamptz,
  arrival_recorded_at timestamptz,
  arrived_at timestamptz,
  call_times timestamptz[],
  access_reported_at timestamptz,
  access_reason public.no_access_reason
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    inspections.id,
    inspections.number,
    inspections.status,
    inspections.starts_at,
    inspections.ends_at,
    inspections.started_at,
    inspections.submitted_at,
    inspections.score,
    inspections.form_version_id,
    inspections.consent_version_id,
    properties.address_text,
    cities.name,
    properties.property_type,
    properties.area_m2,
    properties.floor,
    properties.building_floors,
    properties.year_built,
    inspections.access_name,
    inspections.access_phone,
    profiles.full_name,
    inspections.review_status,
    inspections.changes_requested_at,
    inspections.approved_at,
    reports.arrival_recorded_at,
    reports.arrived_at,
    reports.call_times,
    reports.reported_at,
    reports.reason
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles on profiles.id = inspections.inspector_id
  left join private.inspection_access_reports as reports
    on reports.inspection_id = inspections.id
    and reports.inspector_id = inspections.inspector_id
    and reports.visit_starts_at = inspections.starts_at
    and reports.superseded_at is null
  where inspections.id = p_inspection_id
    and inspections.inspector_id = (select auth.uid())
    and (select private.is_current_inspector())
    and inspections.status <> 'cancelled';
$$;

revoke execute on function public.inspector_workspace(uuid) from public, anon;
grant execute on function public.inspector_workspace(uuid) to authenticated;

create or replace function public.admin_inspections(
  p_from timestamptz,
  p_to timestamptz,
  p_city_id uuid default null,
  p_unassigned_only boolean default false
)
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_id uuid,
  city_name text,
  property_type public.listing_property_type,
  area_m2 numeric,
  floor smallint,
  building_floors smallint,
  client_name text,
  client_phone text,
  access_mode public.inspection_access_mode,
  access_name text,
  access_phone text,
  access_tags text[],
  access_notes text,
  inspector_id uuid,
  inspector_name text,
  price numeric,
  currency text,
  payment_status public.inspection_payment_status,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  if p_unassigned_only then
    return query
    select
      inspections.id,
      inspections.number,
      inspections.status,
      inspections.starts_at,
      inspections.ends_at,
      properties.address_text,
      properties.city_id,
      cities.name,
      properties.property_type,
      properties.area_m2,
      properties.floor,
      properties.building_floors,
      client.full_name,
      client.phone,
      inspections.access_mode,
      inspections.access_name,
      inspections.access_phone,
      inspections.access_tags,
      inspections.access_notes,
      inspections.inspector_id,
      inspector.full_name,
      inspections.price,
      inspections.currency,
      inspections.payment_status,
      inspections.created_at
    from public.inspections
    join public.properties on properties.id = inspections.property_id
    join public.cities on cities.id = properties.city_id
    left join public.profiles as client on client.id = inspections.requested_by
    left join public.profiles as inspector on inspector.id = inspections.inspector_id
    where (p_city_id is null or properties.city_id = p_city_id)
      and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
      and inspections.status = 'scheduled'
      and inspections.ends_at > now()
    order by inspections.starts_at, inspections.number;
  elsif not p_unassigned_only then
    return query
    select
      inspections.id,
      inspections.number,
      inspections.status,
      inspections.starts_at,
      inspections.ends_at,
      properties.address_text,
      properties.city_id,
      cities.name,
      properties.property_type,
      properties.area_m2,
      properties.floor,
      properties.building_floors,
      client.full_name,
      client.phone,
      inspections.access_mode,
      inspections.access_name,
      inspections.access_phone,
      inspections.access_tags,
      inspections.access_notes,
      inspections.inspector_id,
      inspector.full_name,
      inspections.price,
      inspections.currency,
      inspections.payment_status,
      inspections.created_at
    from public.inspections
    join public.properties on properties.id = inspections.property_id
    join public.cities on cities.id = properties.city_id
    left join public.profiles as client on client.id = inspections.requested_by
    left join public.profiles as inspector on inspector.id = inspections.inspector_id
    where (p_city_id is null or properties.city_id = p_city_id)
      and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
      and inspections.status not in ('cancelled', 'awaiting_reschedule')
      and inspections.starts_at < p_to
      and inspections.ends_at > p_from
    order by inspections.starts_at, inspections.number;
  end if;
end;
$$;

drop function public.admin_missed_inspections(uuid);

create function public.admin_missed_inspections(p_city_id uuid default null)
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_id uuid,
  city_name text,
  client_name text,
  client_phone text,
  access_name text,
  access_phone text,
  inspector_id uuid,
  inspector_name text,
  former_inspector_name text,
  arrival_recorded_at timestamptz,
  arrived_at timestamptz,
  is_late_arrival boolean,
  call_times timestamptz[],
  access_reported_at timestamptz,
  access_reason public.no_access_reason,
  told_by text,
  access_note text,
  reported_by_name text,
  previous_no_access_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return query
  select
    inspections.id,
    inspections.number,
    inspections.status,
    inspections.starts_at,
    inspections.ends_at,
    properties.address_text,
    properties.city_id,
    cities.name,
    client.full_name,
    client.phone,
    inspections.access_name,
    inspections.access_phone,
    inspections.inspector_id,
    inspector.full_name,
    case when inspections.inspector_id is null then former.full_name end,
    report.arrival_recorded_at,
    report.arrived_at,
    report.arrived_at > inspections.starts_at + private.access_wait(),
    report.call_times,
    report.reported_at,
    report.reason,
    report.told_by,
    report.note,
    reporter.full_name,
    private.previous_no_access(inspections, inspections.starts_at)
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles as client on client.id = inspections.requested_by
  left join public.profiles as inspector on inspector.id = inspections.inspector_id
  left join public.profiles as former on former.id = private.assigned_inspector_of(inspections.id)
  left join lateral (select (private.standing_access_report(inspections)).*) as report on true
  left join public.profiles as reporter on reporter.id = report.inspector_id
  where inspections.status in ('scheduled', 'inspector_assigned')
    and (inspections.ends_at <= now() or report.id is not null)
    and (p_city_id is null or properties.city_id = p_city_id)
    and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
  order by inspections.starts_at, inspections.number;
end;
$$;

comment on function public.admin_missed_inspections(uuid) is 'Visits that were never started and whose end time has passed, and the ones an inspector marked without access, as soon as the mark is made. Arrival and calls are declared by the inspector; arrival_recorded_at is the server time.';

revoke execute on function public.admin_missed_inspections(uuid) from public, anon;
grant execute on function public.admin_missed_inspections(uuid) to authenticated;

drop function public.my_inspections();

create function public.my_inspections()
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  starts_at timestamptz,
  ends_at timestamptz,
  address_text text,
  city_name text,
  city_id uuid,
  property_type public.listing_property_type,
  area_m2 numeric,
  floor smallint,
  building_floors smallint,
  access_mode public.inspection_access_mode,
  access_name text,
  access_phone text,
  access_tags text[],
  access_notes text,
  inspector_name text,
  price numeric,
  currency text,
  payment_status public.inspection_payment_status,
  assigned_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz,
  can_reschedule boolean,
  can_cancel boolean,
  reschedule_until timestamptz,
  reschedule_blocked_by text,
  visit_notice text,
  is_notice_open boolean,
  choose_by timestamptz,
  previous_no_access_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    inspections.id,
    inspections.number,
    inspections.status,
    inspections.starts_at,
    inspections.ends_at,
    properties.address_text,
    cities.name,
    properties.city_id,
    properties.property_type,
    properties.area_m2,
    properties.floor,
    properties.building_floors,
    inspections.access_mode,
    inspections.access_name,
    inspections.access_phone,
    inspections.access_tags,
    inspections.access_notes,
    inspector.full_name,
    inspections.price,
    inspections.currency,
    inspections.payment_status,
    inspections.assigned_at,
    inspections.cancelled_at,
    inspections.created_at,
    block.reason is null,
    inspections.status = 'awaiting_reschedule'
      or (inspections.status in ('scheduled', 'inspector_assigned') and inspections.starts_at > now()),
    case when block.reason is null and inspections.status <> 'awaiting_reschedule' then inspections.starts_at - private.client_reschedule_notice() end,
    block.reason,
    notice.kind,
    case when notice.kind is not null then outcomes.informed_at is not null end,
    case when inspections.status = 'awaiting_reschedule' then private.reply_deadline(outcomes.informed_at) end,
    case when notice.kind = 'second_no_access' then private.previous_no_access(inspections, inspections.starts_at) end
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles as inspector on inspector.id = inspections.inspector_id
  cross join lateral (select private.client_reschedule_block(inspections) as reason) as block
  left join private.inspection_visit_outcomes as outcomes
    on outcomes.inspection_id = inspections.id and outcomes.superseded_at is null
  cross join lateral (
    select case
      when outcomes.id is null then null
      when inspections.status = 'awaiting_reschedule' then
        case
          when outcomes.is_counted then 'no_access'
          when outcomes.outcome = 'we_cannot_come' then 'we_cannot_come'
          else 'visit_not_held'
        end
      when inspections.cancel_code = 'no_answer' then 'no_answer'
      when inspections.cancel_code = 'no_access' and outcomes.is_counted then 'second_no_access'
      when inspections.cancel_code = 'no_access' then 'visit_not_held'
    end as kind
  ) as notice
  where inspections.requested_by = (select auth.uid())
  order by inspections.starts_at desc;
$$;

comment on function public.my_inspections() is 'The visits of the caller. reschedule_until is the last moment for the single move; reschedule_blocked_by is the error code reschedule_inspection would answer. visit_notice names the message about a visit that did not take place (no_access, visit_not_held, we_cannot_come, second_no_access, no_answer); choose_by is null until the client is informed, through open_visit_notice or by phone.';

revoke execute on function public.my_inspections() from public, anon;
grant execute on function public.my_inspections() to authenticated;

create function public.admin_awaiting_inspections(p_city_id uuid default null)
returns table (
  id uuid,
  outcome_id uuid,
  number integer,
  starts_at timestamptz,
  address_text text,
  city_id uuid,
  city_name text,
  client_name text,
  client_phone text,
  inspector_name text,
  outcome public.visit_outcome,
  is_counted boolean,
  reason text,
  decided_by_name text,
  decided_at timestamptz,
  informed_at timestamptz,
  is_informed_by_phone boolean,
  choose_by timestamptz,
  is_overdue boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return query
  select
    inspections.id,
    outcomes.id,
    inspections.number,
    inspections.starts_at,
    properties.address_text,
    properties.city_id,
    cities.name,
    client.full_name,
    client.phone,
    inspector.full_name,
    outcomes.outcome,
    outcomes.is_counted,
    outcomes.reason,
    decider.full_name,
    outcomes.created_at,
    outcomes.informed_at,
    case when outcomes.informed_at is not null then outcomes.informed_by is distinct from inspections.requested_by end,
    private.reply_deadline(outcomes.informed_at),
    coalesce(now() > private.reply_deadline(outcomes.informed_at), false)
  from public.inspections
  join private.inspection_visit_outcomes as outcomes
    on outcomes.inspection_id = inspections.id and outcomes.superseded_at is null
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles as client on client.id = inspections.requested_by
  left join public.profiles as inspector on inspector.id = outcomes.inspector_id
  left join public.profiles as decider on decider.id = outcomes.decided_by
  where inspections.status = 'awaiting_reschedule'
    and (p_city_id is null or properties.city_id = p_city_id)
    and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
  order by outcomes.informed_at nulls first, outcomes.created_at;
end;
$$;

comment on function public.admin_awaiting_inspections(uuid) is 'Visits waiting for the client to choose another day. Without informed_at the client still has to be called; is_overdue means the three working days passed without an answer.';

create function public.admin_visit_outcomes(p_inspection_id uuid)
returns table (
  id uuid,
  visit_starts_at timestamptz,
  inspector_name text,
  outcome public.visit_outcome,
  is_counted boolean,
  reason text,
  decided_by_name text,
  decided_at timestamptz,
  informed_at timestamptz,
  arrival_recorded_at timestamptz,
  arrived_at timestamptz,
  call_times timestamptz[],
  access_reported_at timestamptz,
  access_reason public.no_access_reason,
  told_by text,
  access_note text,
  late_call_at timestamptz,
  late_agreed_start timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return query
  select
    outcomes.id,
    outcomes.visit_starts_at,
    inspector.full_name,
    outcomes.outcome,
    outcomes.is_counted,
    outcomes.reason,
    decider.full_name,
    outcomes.created_at,
    outcomes.informed_at,
    reports.arrival_recorded_at,
    reports.arrived_at,
    reports.call_times,
    reports.reported_at,
    reports.reason,
    reports.told_by,
    reports.note,
    outcomes.late_call_at,
    outcomes.late_agreed_start
  from private.inspection_visit_outcomes as outcomes
  join public.inspections on inspections.id = outcomes.inspection_id
  left join private.inspection_access_reports as reports on reports.id = outcomes.access_report_id
  left join public.profiles as inspector on inspector.id = outcomes.inspector_id
  left join public.profiles as decider on decider.id = outcomes.decided_by
  where outcomes.inspection_id = p_inspection_id
    and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
  order by outcomes.visit_starts_at desc, outcomes.created_at desc;
end;
$$;

comment on function public.admin_visit_outcomes(uuid) is 'Every decision about one booking with the evidence behind it, newest visit first, so an admin can correct one later.';

revoke execute on function public.record_inspection_arrival(uuid) from public, anon;
grant execute on function public.record_inspection_arrival(uuid) to authenticated;

revoke execute on function public.record_inspection_call(uuid) from public, anon;
grant execute on function public.record_inspection_call(uuid) to authenticated;

revoke execute on function public.report_no_access(uuid, public.no_access_reason, timestamptz, timestamptz[], text, text) from public, anon;
grant execute on function public.report_no_access(uuid, public.no_access_reason, timestamptz, timestamptz[], text, text) to authenticated;

revoke execute on function public.withdraw_no_access_report(uuid) from public, anon;
grant execute on function public.withdraw_no_access_report(uuid) to authenticated;

revoke execute on function public.dismiss_no_access_report(uuid, text) from public, anon;
grant execute on function public.dismiss_no_access_report(uuid, text) to authenticated;

revoke execute on function public.resolve_visit(uuid, public.visit_outcome, timestamptz, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.resolve_visit(uuid, public.visit_outcome, timestamptz, text, timestamptz, timestamptz) to authenticated;

revoke execute on function public.correct_visit_outcome(uuid, public.visit_outcome, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.correct_visit_outcome(uuid, public.visit_outcome, text, timestamptz, timestamptz) to authenticated;

revoke execute on function public.open_visit_notice(uuid) from public, anon;
grant execute on function public.open_visit_notice(uuid) to authenticated;

revoke execute on function public.record_client_call(uuid) from public, anon;
grant execute on function public.record_client_call(uuid) to authenticated;

revoke execute on function public.admin_awaiting_inspections(uuid) from public, anon;
grant execute on function public.admin_awaiting_inspections(uuid) to authenticated;

revoke execute on function public.admin_visit_outcomes(uuid) from public, anon;
grant execute on function public.admin_visit_outcomes(uuid) to authenticated;
