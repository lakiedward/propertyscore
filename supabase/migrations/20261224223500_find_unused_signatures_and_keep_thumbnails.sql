drop function private.next_cancelled_visit_file(text);

create function private.next_unused_inspection_file(p_after text default null)
returns table (path text, is_overdue boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    files.name,
    case
      when inspections.status = 'cancelled'
        then greatest(inspections.cancelled_at, files.created_at) < now() - interval '25 hours'
      else files.created_at < now() - interval '48 hours'
    end
  from public.inspections
  cross join lateral (
    select
      inspections.id::text || case when inspections.status = 'cancelled' then '' else '/signature' end as path
  ) as folder
  cross join lateral (
    select objects.name, objects.created_at
    from storage.objects
    where objects.bucket_id = 'inspection-media'
      and objects.name collate "C" > coalesce(p_after, '') collate "C"
      and objects.name collate "C" >= (folder.path || '/') collate "C"
      and objects.name collate "C" < (folder.path || '0') collate "C"
      and (inspections.status = 'cancelled' or objects.created_at <= now() - interval '24 hours')
      and not exists (
        select 1 from public.inspection_consents where inspection_consents.signature_path = objects.name
      )
      and not exists (
        select 1 from public.inspection_media
        where inspection_media.path in (objects.name, regexp_replace(objects.name, '-thumb\.webp$', '.webp'))
      )
    order by objects.name collate "C"
    limit 1
  ) as files
  where inspections.id >= coalesce(left(p_after, 36)::uuid, '00000000-0000-0000-0000-000000000000')
    and (inspections.status <> 'cancelled' or inspections.cancelled_at <= now() - interval '1 hour')
    and exists (select 1 from private.inspection_file_cleanup where not is_paused)
  order by inspections.id, files.name collate "C"
  limit 1;
$$;

comment on function private.next_unused_inspection_file(text) is 'The next file after p_after in inspection-media that nothing uses: any file of a visit cancelled at least an hour ago, and a signature uploaded at least 24 hours ago to any other visit. Never the signature of a saved consent, a registered photo or video, or the thumbnail of a registered photo. An unregistered photo or video of a visit that was not cancelled is not returned. The worker reads one row right before each deletion through the Storage API, so every deletion checks the current state. is_overdue marks a file that could have been deleted for a day.';

revoke execute on function private.next_unused_inspection_file(text) from public, anon, authenticated;

alter policy "Assigned inspectors delete unregistered files of their open inspections"
  on storage.objects
  using (
    bucket_id = 'inspection-media'
    and not exists (
      select 1 from public.inspection_media
      where inspection_media.path in (objects.name, regexp_replace(objects.name, '-thumb\.webp$', '.webp'))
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
