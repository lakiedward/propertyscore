create type public.inspection_review_status as enum ('not_submitted', 'submitted', 'changes_requested', 'approved');

alter table public.inspections
  add column review_status public.inspection_review_status not null default 'not_submitted',
  add column review_version integer not null default 0 check (review_version >= 0),
  add column resubmitted_at timestamptz,
  add column changes_requested_at timestamptz,
  add column approved_at timestamptz,
  add column approved_by uuid references auth.users (id) on delete set null;

update public.inspections
set review_status = 'submitted', review_version = 1
where status = 'completed';

update public.inspections
set review_status = 'approved', review_version = 1, approved_at = coalesce(submitted_at, updated_at)
where status = 'book_ready';

alter table public.inspections
  add constraint inspections_review_completed_check
    check ((status = 'completed') = (review_status in ('submitted', 'changes_requested'))),
  add constraint inspections_review_approved_check
    check ((status = 'book_ready') = (review_status = 'approved')),
  add constraint inspections_approved_at_check
    check ((review_status = 'approved') = (approved_at is not null)),
  add constraint inspections_changes_requested_at_check
    check (review_status <> 'changes_requested' or changes_requested_at is not null);

create index inspections_review_status_idx on public.inspections (review_status, submitted_at)
where review_status <> 'not_submitted';
create index inspections_approved_by_idx on public.inspections (approved_by);

comment on column public.inspections.review_status is 'Internal review of a submitted inspection. Not readable by authenticated: the client must not see that an inspection was sent back. Admins and the assigned inspector receive it through RPCs.';
comment on column public.inspections.review_version is 'Grows with every submission and review decision. An admin decision names the version it was taken on, so it is refused when the inspection changed in the meantime.';
comment on column public.inspections.resubmitted_at is 'Last resubmission after a request for changes; submitted_at keeps the first submission.';
comment on column public.inspections.changes_requested_at is 'Last request for changes, kept after the inspector answers or an admin withdraws it.';

create table public.inspection_review_notes (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  question_id uuid references public.inspection_form_questions (id) on delete restrict,
  round smallint not null check (round >= 1),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.inspection_review_notes is 'What an admin asks the inspector to complete. Append-only: the notes of one request share a round, the last round is current while review_status is changes_requested and the others are history. A note without a question is about the whole inspection. Never readable by the client.';

create index inspection_review_notes_inspection_idx on public.inspection_review_notes (inspection_id, round);
create index inspection_review_notes_question_id_idx on public.inspection_review_notes (question_id);
create index inspection_review_notes_created_by_idx on public.inspection_review_notes (created_by);

alter table public.inspection_review_notes enable row level security;
revoke all on public.inspection_review_notes from anon, authenticated;
grant select on public.inspection_review_notes to authenticated;

create policy "Assigned inspectors and admins read the review notes"
  on public.inspection_review_notes for select to authenticated
  using (
    exists (
      select 1 from public.inspections
      where inspections.id = inspection_review_notes.inspection_id
        and (
          coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
          or (
            coalesce(((select auth.jwt()) -> 'user_roles') ? 'inspector', false)
            and inspections.inspector_id = (select auth.uid())
          )
        )
    )
  );

create function private.accepts_inspection_work(p_inspection public.inspections)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_inspection.status = 'in_progress' or p_inspection.review_status = 'changes_requested';
$$;

create function private.can_change_question_files(p_inspection_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('inspector') and exists (
    select 1 from public.inspections
    where inspections.id::text = p_inspection_id
      and inspections.inspector_id = (select auth.uid())
      and private.accepts_inspection_work(inspections)
  );
$$;

comment on function private.can_change_question_files(text) is 'Used by the storage policies, which run with the rights of the caller and cannot read review_status.';

revoke execute on function private.accepts_inspection_work(public.inspections) from public, anon, authenticated;
revoke execute on function private.can_change_question_files(text) from public, anon;
grant execute on function private.can_change_question_files(text) to authenticated;

drop policy "Assigned inspectors and admins read inspection files" on storage.objects;
create policy "Assigned inspectors and admins read inspection files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'inspection-media'
    and exists (
      select 1 from public.inspections
      where inspections.id::text = (storage.foldername(objects.name))[1]
        and (
          coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
          or (
            coalesce(((select auth.jwt()) -> 'user_roles') ? 'inspector', false)
            and inspections.inspector_id = (select auth.uid())
            and (
              (storage.foldername(objects.name))[2] = 'question'
              or inspections.status = 'inspector_assigned'
            )
          )
        )
    )
  );

drop policy "Assigned inspectors upload files to their open inspections" on storage.objects;
create policy "Assigned inspectors upload files to their open inspections"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'inspection-media'
    and (
      (
        (storage.foldername(objects.name))[2] = 'signature'
        and exists (
          select 1 from public.inspections
          where inspections.id::text = (storage.foldername(objects.name))[1]
            and inspections.inspector_id = (select auth.uid())
            and inspections.status = 'inspector_assigned'
            and now() >= inspections.starts_at - interval '60 minutes'
            and (now() at time zone 'Europe/Bucharest')::date
              = (inspections.starts_at at time zone 'Europe/Bucharest')::date
        )
      )
      or (
        (storage.foldername(objects.name))[2] = 'question'
        and private.can_change_question_files((storage.foldername(objects.name))[1])
      )
    )
  );

drop policy "Assigned inspectors delete unregistered files of their open inspections" on storage.objects;
create policy "Assigned inspectors delete unregistered files of their open inspections"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'inspection-media'
    and not exists (
      select 1 from public.inspection_media
      where inspection_media.path = objects.name
    )
    and (
      (
        (storage.foldername(objects.name))[2] = 'signature'
        and exists (
          select 1 from public.inspections
          where inspections.id::text = (storage.foldername(objects.name))[1]
            and inspections.inspector_id = (select auth.uid())
            and inspections.status = 'inspector_assigned'
        )
      )
      or (
        (storage.foldername(objects.name))[2] = 'question'
        and private.can_change_question_files((storage.foldername(objects.name))[1])
      )
    )
  );

create or replace function public.save_inspection_answer(
  p_inspection_id uuid,
  p_question_id uuid,
  p_answer public.inspection_answer default null,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if not private.accepts_inspection_work(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_in_progress';
  end if;
  if not exists (
    select 1 from public.inspection_form_questions
    where id = p_question_id and form_version_id = target.form_version_id
  ) then
    raise exception using errcode = 'P0001', message = 'question_not_in_form';
  end if;
  if char_length(coalesce(p_note, '')) > 2000 then
    raise exception using errcode = 'P0001', message = 'note_too_long';
  end if;

  insert into public.inspection_answers (inspection_id, question_id, answer, note, answered_by)
  values (p_inspection_id, p_question_id, p_answer, coalesce(p_note, ''), (select auth.uid()))
  on conflict (inspection_id, question_id) do update
  set answer = coalesce(excluded.answer, inspection_answers.answer),
    note = excluded.note,
    answered_by = excluded.answered_by
  where inspection_answers.note is distinct from excluded.note
    or (excluded.answer is not null and inspection_answers.answer is distinct from excluded.answer);
end;
$$;

create or replace function public.add_inspection_media(
  p_inspection_id uuid,
  p_question_id uuid,
  p_kind public.inspection_media_kind,
  p_path text,
  p_mime_type text,
  p_size_bytes bigint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  media_id uuid;
  existing integer;
  stored_type text;
  stored_size bigint;
  registered public.inspection_media;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if not private.accepts_inspection_work(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_in_progress';
  end if;
  if not exists (
    select 1 from public.inspection_form_questions
    where id = p_question_id and form_version_id = target.form_version_id
  ) then
    raise exception using errcode = 'P0001', message = 'question_not_in_form';
  end if;
  select objects.metadata ->> 'mimetype', (objects.metadata ->> 'size')::bigint
  into stored_type, stored_size
  from storage.objects
  where objects.bucket_id = 'inspection-media'
    and objects.name = p_path
    and p_path like p_inspection_id::text || '/question/%';
  if not found then
    raise exception using errcode = 'P0001', message = 'media_missing';
  end if;
  stored_type := coalesce(stored_type, p_mime_type);
  if stored_type is null
    or (p_kind = 'photo' and stored_type not like 'image/%')
    or (p_kind = 'video' and stored_type not like 'video/%') then
    raise exception using errcode = 'P0001', message = 'media_type_invalid';
  end if;

  select * into registered from public.inspection_media where inspection_media.path = p_path;
  if registered.id is not null then
    if registered.inspection_id = p_inspection_id and registered.question_id = p_question_id then
      return registered.id;
    end if;
    raise exception using errcode = 'P0001', message = 'media_path_taken';
  end if;

  select count(*) into existing from public.inspection_media
  where inspection_id = p_inspection_id and question_id = p_question_id and kind = p_kind;
  if (p_kind = 'photo' and existing >= 10) or (p_kind = 'video' and existing >= 3) then
    raise exception using errcode = 'P0001', message = 'media_limit_reached';
  end if;

  insert into public.inspection_media (
    inspection_id, question_id, kind, path, mime_type, size_bytes, created_by
  )
  values (
    p_inspection_id,
    p_question_id,
    p_kind,
    p_path,
    stored_type,
    coalesce(stored_size, p_size_bytes),
    (select auth.uid())
  )
  returning id into media_id;

  return media_id;
end;
$$;

create or replace function public.remove_inspection_media(p_media_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  media public.inspection_media;
  target public.inspections;
begin
  select * into media from public.inspection_media where id = p_media_id;
  if media.id is null then
    raise exception using errcode = 'P0001', message = 'media_missing';
  end if;
  target := private.lock_assigned_inspection(media.inspection_id);
  if not private.accepts_inspection_work(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_in_progress';
  end if;
  delete from public.inspection_media where id = p_media_id;
  update public.inspection_answers
  set answered_by = (select auth.uid())
  where inspection_id = media.inspection_id and question_id = media.question_id;
  return media.path;
end;
$$;

comment on function public.remove_inspection_media(uuid) is 'Also touches the answer of the question, so a removed file counts as a change made after the last request.';

create function private.freeze_inspection_score(p_inspection_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.inspections
  set score = private.inspection_total_score(p_inspection_id),
    category_scores = (
      select jsonb_agg(
        jsonb_build_object('key', scores.key, 'weight', scores.weight, 'score', round(scores.score, 1))
      )
      from private.inspection_category_scores(p_inspection_id) as scores
    )
  where id = p_inspection_id;
$$;

create function private.is_inspection_complete(p_inspection_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from private.inspection_category_scores(p_inspection_id) as scores
    where scores.answered < scores.total
  ) and private.inspection_missing_media(p_inspection_id) = 0;
$$;

create function private.inspection_gaps(p_inspection_id uuid)
returns table (question_id uuid, missing text)
language sql
stable
security definer
set search_path = ''
as $$
  select question.id, gap.missing
  from public.inspections
  join public.inspection_form_questions as question
    on question.form_version_id = inspections.form_version_id
  join public.inspection_form_categories as category on category.id = question.category_id
  left join public.inspection_answers as answer
    on answer.inspection_id = inspections.id and answer.question_id = question.id
  cross join lateral (
    select 'answer' as missing where answer.answer is null
    union all
    select question.required_media::text
    where question.required_media <> 'none'
      and answer.answer is distinct from 'not_applicable'
      and not exists (
        select 1 from public.inspection_media as media
        where media.inspection_id = inspections.id
          and media.question_id = question.id
          and media.kind::text = question.required_media::text
      )
  ) as gap
  where inspections.id = p_inspection_id
  order by category.position, question.position, gap.missing;
$$;

create function private.is_active_inspector(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.inspector_profiles
    join public.user_roles
      on user_roles.user_id = inspector_profiles.user_id and user_roles.role = 'inspector'
    where inspector_profiles.user_id = p_user_id and inspector_profiles.is_active
  );
$$;

create function private.lock_inspection_for_review(
  p_inspection_id uuid,
  p_review_version integer,
  p_expected public.inspection_review_status
)
returns public.inspections
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  if (select auth.uid()) is null or not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  target := private.lock_inspection(p_inspection_id);
  if target.review_status <> p_expected or target.review_version is distinct from p_review_version then
    raise exception using errcode = 'P0001', message = 'inspection_review_changed';
  end if;
  return target;
end;
$$;

create or replace function public.submit_inspection(p_inspection_id uuid, p_owner_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if target.status <> 'in_progress' then
    raise exception using errcode = 'P0001', message = 'inspection_not_in_progress';
  end if;
  if char_length(btrim(coalesce(p_owner_name, ''))) not between 1 and 120 then
    raise exception using errcode = 'P0001', message = 'owner_name_required';
  end if;
  if not private.is_inspection_complete(p_inspection_id) then
    raise exception using errcode = 'P0001', message = 'inspection_incomplete';
  end if;

  update public.inspections
  set status = 'completed',
    review_status = 'submitted',
    review_version = review_version + 1,
    submitted_at = now(),
    completion_confirmed_by = btrim(p_owner_name)
  where id = p_inspection_id;
  perform private.freeze_inspection_score(p_inspection_id);

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  select id, 'submitted', (select auth.uid()), jsonb_build_object('score', score)
  from public.inspections where id = p_inspection_id;
end;
$$;

create function public.resubmit_inspection(p_inspection_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if target.review_status <> 'changes_requested' then
    raise exception using errcode = 'P0001', message = 'inspection_changes_not_requested';
  end if;
  if not private.is_inspection_complete(p_inspection_id) then
    raise exception using errcode = 'P0001', message = 'inspection_incomplete';
  end if;

  update public.inspections
  set review_status = 'submitted', review_version = review_version + 1, resubmitted_at = now()
  where id = p_inspection_id;
  perform private.freeze_inspection_score(p_inspection_id);

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  select id, 'resubmitted', (select auth.uid()), jsonb_build_object('score', score)
  from public.inspections where id = p_inspection_id;
end;
$$;

create function public.request_inspection_changes(p_inspection_id uuid, p_review_version integer, p_notes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  v_round smallint;
begin
  target := private.lock_inspection_for_review(p_inspection_id, p_review_version, 'submitted');
  if not private.is_active_inspector(target.inspector_id) then
    raise exception using errcode = 'P0001', message = 'inspector_not_active';
  end if;
  if jsonb_typeof(p_notes) is distinct from 'array' then
    raise exception using errcode = 'P0001', message = 'review_notes_invalid';
  end if;
  if jsonb_array_length(p_notes) not between 1 and 100 or exists (
    select 1 from jsonb_array_elements(p_notes) as note
    where char_length(btrim(coalesce(note ->> 'body', ''))) not between 1 and 1000
  ) then
    raise exception using errcode = 'P0001', message = 'review_notes_invalid';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_notes) as note
    where note ->> 'question_id' is not null
      and not exists (
        select 1 from public.inspection_form_questions as question
        where question.id::text = lower(note ->> 'question_id')
          and question.form_version_id = target.form_version_id
      )
  ) then
    raise exception using errcode = 'P0001', message = 'question_not_in_form';
  end if;

  select coalesce(max(round), 0) + 1 into v_round
  from public.inspection_review_notes where inspection_id = p_inspection_id;

  insert into public.inspection_review_notes (inspection_id, question_id, round, body, created_by)
  select p_inspection_id, (note ->> 'question_id')::uuid, v_round, btrim(note ->> 'body'), (select auth.uid())
  from jsonb_array_elements(p_notes) as note;

  update public.inspections
  set review_status = 'changes_requested', review_version = review_version + 1, changes_requested_at = now()
  where id = p_inspection_id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  values (
    p_inspection_id,
    'changes_requested',
    (select auth.uid()),
    jsonb_build_object('round', v_round, 'notes', jsonb_array_length(p_notes))
  );
end;
$$;

create function public.withdraw_inspection_changes(p_inspection_id uuid, p_review_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_inspection_for_review(p_inspection_id, p_review_version, 'changes_requested');

  update public.inspections
  set review_status = 'submitted', review_version = review_version + 1
  where id = p_inspection_id;
  perform private.freeze_inspection_score(p_inspection_id);

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  select id, 'changes_withdrawn', (select auth.uid()), jsonb_build_object('score', score)
  from public.inspections where id = p_inspection_id;
end;
$$;

comment on function public.withdraw_inspection_changes(uuid, integer) is 'The inspector may have changed answers or files since the request, so the score is computed again. What is missing by then only blocks the approval.';

create function public.approve_inspection(
  p_inspection_id uuid,
  p_review_version integer,
  p_is_content_checked boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_inspection_for_review(p_inspection_id, p_review_version, 'submitted');
  if p_is_content_checked is distinct from true then
    raise exception using errcode = 'P0001', message = 'content_check_required';
  end if;
  if not private.is_inspection_complete(p_inspection_id) then
    raise exception using errcode = 'P0001', message = 'inspection_incomplete';
  end if;

  update public.inspections
  set status = 'book_ready',
    review_status = 'approved',
    review_version = review_version + 1,
    approved_at = now(),
    approved_by = (select auth.uid())
  where id = p_inspection_id;

  insert into public.inspection_events (inspection_id, kind, actor_id, details)
  select id, 'approved', (select auth.uid()), jsonb_build_object('score', score, 'content_checked', true)
  from public.inspections where id = p_inspection_id;
end;
$$;

create function public.admin_inspection_reviews(
  p_review_status public.inspection_review_status,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  review_status public.inspection_review_status,
  address_text text,
  city_name text,
  inspector_name text,
  is_inspector_active boolean,
  starts_at timestamptz,
  score numeric,
  problem_count integer,
  not_applicable_count integer,
  waiting_since timestamptz,
  submitted_at timestamptz,
  resubmitted_at timestamptz,
  changes_requested_at timestamptz,
  approved_at timestamptz,
  total_count bigint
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
  with matching as (
    select
      inspections.*,
      case inspections.review_status
        when 'submitted' then greatest(inspections.submitted_at, inspections.resubmitted_at)
        when 'changes_requested' then inspections.changes_requested_at
        else inspections.approved_at
      end as since,
      count(*) over () as matching_count
    from public.inspections
    where inspections.review_status = p_review_status
      and inspections.review_status <> 'not_submitted'
      and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()))
  )
  select
    matching.id,
    matching.number,
    matching.status,
    matching.review_status,
    properties.address_text,
    cities.name,
    inspector.full_name,
    private.is_active_inspector(matching.inspector_id),
    matching.starts_at,
    matching.score,
    answers.problems,
    answers.not_applicable,
    matching.since,
    matching.submitted_at,
    matching.resubmitted_at,
    matching.changes_requested_at,
    matching.approved_at,
    matching.matching_count
  from matching
  join public.properties on properties.id = matching.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles as inspector on inspector.id = matching.inspector_id
  cross join lateral (
    select
      count(*) filter (where answer.answer = 'problem')::integer as problems,
      count(*) filter (where answer.answer = 'not_applicable')::integer as not_applicable
    from public.inspection_answers as answer
    where answer.inspection_id = matching.id
  ) as answers
  order by
    case when p_review_status = 'approved' then matching.since end desc,
    matching.since,
    matching.number
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

comment on function public.admin_inspection_reviews(public.inspection_review_status, integer, integer) is 'One tab of the review list, for the test group of the admin. The longest waiting come first, the approved ones newest first.';

create function public.admin_inspection_review_counts()
returns table (submitted integer, changes_requested integer, approved integer)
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
    count(*) filter (where inspections.review_status = 'submitted')::integer,
    count(*) filter (where inspections.review_status = 'changes_requested')::integer,
    count(*) filter (where inspections.review_status = 'approved')::integer
  from public.inspections
  where inspections.review_status <> 'not_submitted'
    and private.is_test_account(inspections.requested_by) = (select private.is_test_account(auth.uid()));
end;
$$;

create function public.admin_inspection_review(p_inspection_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  select * into target from public.inspections where id = p_inspection_id;
  if target.id is null
    or target.review_status = 'not_submitted'
    or private.is_test_account(target.requested_by) <> (select private.is_test_account(auth.uid())) then
    raise exception using errcode = 'P0001', message = 'inspection_not_found';
  end if;

  return jsonb_build_object(
    'id', target.id,
    'number', target.number,
    'status', target.status,
    'review_status', target.review_status,
    'review_version', target.review_version,
    'form_version_id', target.form_version_id,
    'starts_at', target.starts_at,
    'started_at', target.started_at,
    'submitted_at', target.submitted_at,
    'resubmitted_at', target.resubmitted_at,
    'changes_requested_at', target.changes_requested_at,
    'approved_at', target.approved_at,
    'approved_by_name', (select full_name from public.profiles where id = target.approved_by),
    'completion_confirmed_by', target.completion_confirmed_by,
    'property', (
      select jsonb_build_object(
        'address_text', properties.address_text,
        'city_name', cities.name,
        'property_type', properties.property_type,
        'area_m2', properties.area_m2,
        'floor', properties.floor,
        'building_floors', properties.building_floors,
        'year_built', properties.year_built
      )
      from public.properties
      join public.cities on cities.id = properties.city_id
      where properties.id = target.property_id
    ),
    'client_name', (select full_name from public.profiles where id = target.requested_by),
    'inspector_name', (select full_name from public.profiles where id = target.inspector_id),
    'inspector_phone', (select phone from public.profiles where id = target.inspector_id),
    'is_inspector_active', private.is_active_inspector(target.inspector_id),
    'score', private.inspection_total_score(target.id),
    'categories', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'category_id', scores.category_id,
            'answered', scores.answered,
            'total', scores.total,
            'score', round(scores.score, 1)
          )
        ),
        '[]'
      )
      from private.inspection_category_scores(target.id) as scores
    ),
    'problem_count', (
      select count(*) from public.inspection_answers
      where inspection_id = target.id and answer = 'problem'
    ),
    'not_applicable_count', (
      select count(*) from public.inspection_answers
      where inspection_id = target.id and answer = 'not_applicable'
    ),
    'missing', (
      select coalesce(jsonb_agg(jsonb_build_object('question_id', gaps.question_id, 'missing', gaps.missing)), '[]')
      from private.inspection_gaps(target.id) as gaps
    ),
    'changed_question_ids', (
      select coalesce(jsonb_agg(changed.question_id), '[]')
      from (
        select question_id from public.inspection_answers
        where inspection_id = target.id and updated_at > target.changes_requested_at
        union
        select question_id from public.inspection_media
        where inspection_id = target.id and created_at > target.changes_requested_at
      ) as changed
    ),
    'notes', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', notes.id,
            'question_id', notes.question_id,
            'round', notes.round,
            'body', notes.body,
            'author_name', author.full_name,
            'created_at', notes.created_at
          )
          order by notes.round, category.position nulls first, question.position, notes.id
        ),
        '[]'
      )
      from public.inspection_review_notes as notes
      left join public.inspection_form_questions as question on question.id = notes.question_id
      left join public.inspection_form_categories as category on category.id = question.category_id
      left join public.profiles as author on author.id = notes.created_by
      where notes.inspection_id = target.id
    )
  );
end;
$$;

comment on function public.admin_inspection_review(uuid) is 'What the review page needs beyond the tables an admin already reads (form, answers, media, consent) and inspection_history: scores, gaps, questions changed after the last request and the notes of every round.';

create function public.inspector_history(p_limit integer default 20, p_offset integer default 0)
returns table (
  id uuid,
  number integer,
  status public.inspection_status,
  review_status public.inspection_review_status,
  starts_at timestamptz,
  city_name text,
  submitted_at timestamptz,
  total_count bigint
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
    inspections.review_status,
    inspections.starts_at,
    cities.name,
    inspections.submitted_at,
    count(*) over ()
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  where inspections.inspector_id = (select auth.uid())
    and private.has_role('inspector')
    and inspections.review_status <> 'not_submitted'
  order by inspections.submitted_at desc, inspections.number desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

comment on function public.inspector_history(integer, integer) is 'The inspections the caller submitted, without address or phone.';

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
  approved_at timestamptz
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
    inspections.approved_at
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  left join public.profiles on profiles.id = inspections.inspector_id
  where inspections.id = p_inspection_id
    and inspections.inspector_id = (select auth.uid())
    and private.has_role('inspector')
    and inspections.status <> 'cancelled';
$$;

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
  changes_requested_at timestamptz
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
    inspections.changes_requested_at
  from public.inspections
  join public.properties on properties.id = inspections.property_id
  join public.cities on cities.id = properties.city_id
  where inspections.inspector_id = (select auth.uid())
    and private.has_role('inspector')
    and inspections.status <> 'cancelled'
    and (
      (inspections.starts_at < p_to and inspections.ends_at > p_from)
      or private.accepts_inspection_work(inspections)
    )
  order by inspections.starts_at;
$$;

revoke execute on function
  private.freeze_inspection_score(uuid),
  private.is_inspection_complete(uuid),
  private.inspection_gaps(uuid),
  private.is_active_inspector(uuid),
  private.lock_inspection_for_review(uuid, integer, public.inspection_review_status)
from public, anon, authenticated;

revoke execute on function
  public.inspector_workspace(uuid),
  public.inspector_agenda(timestamptz, timestamptz),
  public.resubmit_inspection(uuid),
  public.request_inspection_changes(uuid, integer, jsonb),
  public.withdraw_inspection_changes(uuid, integer),
  public.approve_inspection(uuid, integer, boolean),
  public.admin_inspection_reviews(public.inspection_review_status, integer, integer),
  public.admin_inspection_review_counts(),
  public.admin_inspection_review(uuid),
  public.inspector_history(integer, integer)
from public, anon;

grant execute on function
  public.inspector_workspace(uuid),
  public.inspector_agenda(timestamptz, timestamptz),
  public.resubmit_inspection(uuid),
  public.request_inspection_changes(uuid, integer, jsonb),
  public.withdraw_inspection_changes(uuid, integer),
  public.approve_inspection(uuid, integer, boolean),
  public.admin_inspection_reviews(public.inspection_review_status, integer, integer),
  public.admin_inspection_review_counts(),
  public.admin_inspection_review(uuid),
  public.inspector_history(integer, integer)
to authenticated;
