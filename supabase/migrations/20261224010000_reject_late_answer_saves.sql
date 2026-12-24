alter table public.inspection_answers
  add column version integer not null default 1 check (version > 0),
  add column saved_by_tab uuid,
  add column save_sequence bigint,
  add constraint inspection_answers_save_order_check
    check ((saved_by_tab is null) = (save_sequence is null));

comment on column public.inspection_answers.version is 'Grows with every accepted save, also when the values stay the same. A question without a row counts as version 0.';
comment on column public.inspection_answers.saved_by_tab is 'Random id of the browser tab that saved last. Null for a save without order.';
comment on column public.inspection_answers.save_sequence is 'Number of the last save within its tab.';

drop trigger inspection_answers_set_updated_at on public.inspection_answers;
create trigger inspection_answers_set_updated_at
  before update of answer, note, answered_by on public.inspection_answers
  for each row execute function private.set_updated_at();

drop function public.save_inspection_answer(uuid, uuid, public.inspection_answer, text);

create function public.save_inspection_answer(
  p_inspection_id uuid,
  p_question_id uuid,
  p_answer public.inspection_answer default null,
  p_note text default '',
  p_base_version integer default null,
  p_tab_id uuid default null,
  p_sequence bigint default null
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

comment on function public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint) is 'Returns the version of the answer after the save. p_base_version is the version the tab last read, p_tab_id identifies the tab and p_sequence grows with each save of that tab. A save that arrives after a newer one of the same tab is refused with answer_save_outdated, and one based on a version that something else replaced with answer_changed_elsewhere. Without the three values the save is written as it comes, for tabs that still run the earlier site.';

revoke execute on function public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint) from public, anon;
grant execute on function public.save_inspection_answer(uuid, uuid, public.inspection_answer, text, integer, uuid, bigint) to authenticated;
