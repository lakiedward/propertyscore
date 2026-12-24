create function private.require_seen_review_request(
  p_inspection public.inspections,
  p_changes_requested_at timestamptz
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_inspection.review_status = 'changes_requested'
    and p_inspection.changes_requested_at is distinct from p_changes_requested_at then
    raise exception using errcode = 'P0001', message = 'review_request_changed';
  end if;
end;
$$;

comment on function private.require_seen_review_request(public.inspections, timestamptz) is 'While changes are requested, refuses a caller that names another request or none. Called with the inspection row locked, so an admin cannot replace the request in between.';

revoke execute on function private.require_seen_review_request(public.inspections, timestamptz) from public, anon, authenticated;

drop function public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint);

create function public.save_inspection_answer(
  p_inspection_id uuid,
  p_question_id uuid,
  p_answer public.inspection_answer default null,
  p_note text default '',
  p_base_version integer default null,
  p_tab_id uuid default null,
  p_sequence bigint default null,
  p_changes_requested_at timestamptz default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.inspections;
  stored public.inspection_answers;
  new_note text := coalesce(p_note, '');
  is_same boolean;
  saved_version integer;
begin
  target := private.lock_assigned_inspection(p_inspection_id);
  if not private.accepts_inspection_work(target) then
    raise exception using errcode = 'P0001', message = 'inspection_not_in_progress';
  end if;
  perform private.require_seen_review_request(target, p_changes_requested_at);
  if not exists (
    select 1 from public.inspection_form_questions
    where id = p_question_id and form_version_id = target.form_version_id
  ) then
    raise exception using errcode = 'P0001', message = 'question_not_in_form';
  end if;
  if char_length(new_note) > 2000 then
    raise exception using errcode = 'P0001', message = 'note_too_long';
  end if;
  if num_nonnulls(p_base_version, p_tab_id, p_sequence) not in (0, 3) then
    raise exception using errcode = 'P0001', message = 'answer_order_invalid';
  end if;

  select * into stored from public.inspection_answers
  where inspection_id = p_inspection_id and question_id = p_question_id;
  is_same := stored.id is not null
    and stored.note = new_note
    and (p_answer is null or stored.answer is not distinct from p_answer);

  if p_tab_id is not null then
    if stored.saved_by_tab = p_tab_id then
      if p_sequence = stored.save_sequence and is_same then
        return stored.version;
      end if;
      if p_sequence <= stored.save_sequence then
        raise exception using errcode = 'P0001', message = 'answer_save_outdated';
      end if;
    elsif p_base_version <> coalesce(stored.version, 0) then
      if is_same then
        return stored.version;
      end if;
      raise exception using errcode = 'P0001', message = 'answer_changed_elsewhere';
    end if;
  end if;

  if is_same then
    update public.inspection_answers
    set version = version + 1, saved_by_tab = p_tab_id, save_sequence = p_sequence
    where id = stored.id
    returning version into saved_version;
    return saved_version;
  end if;

  insert into public.inspection_answers (
    inspection_id, question_id, answer, note, answered_by, saved_by_tab, save_sequence
  )
  values (
    p_inspection_id, p_question_id, p_answer, new_note, (select auth.uid()), p_tab_id, p_sequence
  )
  on conflict (inspection_id, question_id) do update
  set answer = coalesce(excluded.answer, inspection_answers.answer),
    note = excluded.note,
    answered_by = excluded.answered_by,
    version = inspection_answers.version + 1,
    saved_by_tab = excluded.saved_by_tab,
    save_sequence = excluded.save_sequence
  returning version into saved_version;
  return saved_version;
end;
$$;

comment on function public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint, timestamptz) is 'Returns the version of the answer after the save. p_base_version is the version the tab last read, p_tab_id identifies the tab and p_sequence grows with each save of that tab. A save that arrives after a newer one of the same tab is refused with answer_save_outdated, and one based on a version that something else replaced with answer_changed_elsewhere. Without the three values the save is written as it comes, for tabs that still run the earlier site. While changes are requested, p_changes_requested_at must be the changes_requested_at of the request the inspector saw when writing the answer; another value or none is refused with review_request_changed.';

revoke execute on function public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint, timestamptz) from public, anon;
grant execute on function public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint, timestamptz) to authenticated;

drop function public.resubmit_inspection(uuid);

create function public.resubmit_inspection(
  p_inspection_id uuid,
  p_changes_requested_at timestamptz default null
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
  if target.review_status <> 'changes_requested' then
    raise exception using errcode = 'P0001', message = 'inspection_changes_not_requested';
  end if;
  perform private.require_seen_review_request(target, p_changes_requested_at);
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

comment on function public.resubmit_inspection(uuid, timestamptz) is 'p_changes_requested_at is the changes_requested_at of the request the inspector saw. Another value or none is refused with review_request_changed, so an inspection is never sent for a request the inspector has not read.';

revoke execute on function public.resubmit_inspection(uuid, timestamptz) from public, anon;
grant execute on function public.resubmit_inspection(uuid, timestamptz) to authenticated;
