create trigger inspection_file_cleanup_set_updated_at
  before update on private.inspection_file_cleanup
  for each row execute function private.set_updated_at();

create or replace function private.next_cancelled_visit_file(p_after text default null)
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
      where inspection_media.path in (objects.name, regexp_replace(objects.name, '-thumb\.webp$', '.webp'))
    )
    and exists (select 1 from private.inspection_file_cleanup where not is_paused)
  order by objects.name collate "C"
  limit 1;
$$;
