create table private.inspection_file_cleanup (
  id boolean primary key default true check (id),
  is_paused boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table private.inspection_file_cleanup is 'One row. is_paused = true stops every automatic deletion of inspection files, for example when an authority, a court or a lawyer asks to keep them.';

insert into private.inspection_file_cleanup default values;

alter table private.inspection_file_cleanup enable row level security;
revoke all on private.inspection_file_cleanup from public, anon, authenticated;

create function private.next_cancelled_visit_file(p_after text default null)
returns table (path text, is_overdue boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    objects.name,
    greatest(inspections.cancelled_at, objects.created_at) < now() - interval '25 hours'
  from storage.objects
  join public.inspections on inspections.id::text = (storage.foldername(objects.name))[1]
  where objects.bucket_id = 'inspection-media'
    and (p_after is null or objects.name collate "C" > p_after collate "C")
    and inspections.status = 'cancelled'
    and inspections.cancelled_at <= now() - interval '1 hour'
    and not exists (
      select 1 from public.inspection_consents where inspection_consents.signature_path = objects.name
    )
    and not exists (
      select 1 from public.inspection_media
      where inspection_media.path = objects.name
        or (
          inspection_media.path like '%.webp'
          and regexp_replace(inspection_media.path, '\.webp$', '-thumb.webp') = objects.name
        )
    )
    and exists (select 1 from private.inspection_file_cleanup where not is_paused)
  order by objects.name collate "C"
  limit 1;
$$;

comment on function private.next_cancelled_visit_file(text) is 'The next file after p_after that a visit cancelled at least an hour ago left in inspection-media: not the signature of a saved consent, not a registered photo or video, not the thumbnail of a registered photo. The worker reads one row right before each deletion through the Storage API, so every deletion checks the current state. is_overdue marks a file that could have been deleted for a day.';

revoke execute on function private.next_cancelled_visit_file(text) from public, anon, authenticated;
