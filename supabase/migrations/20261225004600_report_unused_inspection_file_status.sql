alter table private.inspection_file_cleanup add column switched_at timestamptz not null default now();

comment on column private.inspection_file_cleanup.switched_at is 'When is_paused last changed, kept by a trigger. Unlike updated_at, it does not move when the row is touched and the switch stays as it was.';

create function private.set_inspection_file_cleanup_switched_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.switched_at := case when new.is_paused is distinct from old.is_paused then now() else old.switched_at end;
  return new;
end;
$$;

revoke execute on function private.set_inspection_file_cleanup_switched_at() from public, anon, authenticated;

create trigger inspection_file_cleanup_set_switched_at
  before update on private.inspection_file_cleanup
  for each row execute function private.set_inspection_file_cleanup_switched_at();

create function private.unused_inspection_file_status()
returns table (is_paused boolean, switched_at timestamptz, overdue_count integer)
language sql
stable
security definer
set search_path = ''
set enable_sort = off
as $$
  with recursive files as (
    select first_file.path, first_file.is_overdue, 1 as position
    from private.next_unused_inspection_file(null) as first_file
    union all
    select next_file.path, next_file.is_overdue, files.position + 1
    from files
    cross join lateral private.next_unused_inspection_file(files.path) as next_file
    where files.position < 1000
  )
  select
    cleanup.is_paused,
    cleanup.switched_at,
    case
      when cleanup.is_paused or cleanup.switched_at > now() - interval '25 hours' then 0
      else (select count(*)::integer from files where files.is_overdue)
    end
  from private.inspection_file_cleanup as cleanup;
$$;

comment on function private.unused_inspection_file_status() is 'Whether the automatic deletion of unused inspection files is paused, since when, and how many files it should have deleted more than a day ago, counted from Storage, so a stopped worker shows too. Zero while paused and for 25 hours after the switch changes, because files kept during a pause are deleted only after it. Looks at 1000 files at most. Sorting is off because every step takes the next name from the index, and on a small database the planner otherwise sorts all remaining files again at each step.';

revoke execute on function private.unused_inspection_file_status() from public, anon, authenticated;

create function public.admin_unused_inspection_file_status()
returns table (is_paused boolean, switched_at timestamptz, overdue_count integer)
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
  select status.is_paused, status.switched_at, status.overdue_count
  from private.unused_inspection_file_status() as status
  where not private.is_test_account((select auth.uid()));
end;
$$;

comment on function public.admin_unused_inspection_file_status() is 'private.unused_inspection_file_status for an administrator. No row for a test administrator, who sees only test data.';

revoke execute on function public.admin_unused_inspection_file_status() from public, anon;
grant execute on function public.admin_unused_inspection_file_status() to authenticated;
