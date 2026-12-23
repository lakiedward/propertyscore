create function public.readable_inspection_files(p_paths text[])
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select objects.name
  from storage.objects
  join public.inspections on inspections.id::text = (storage.foldername(objects.name))[1]
  where objects.bucket_id = 'inspection-media'
    and objects.name = any(p_paths)
    and (
      (
        private.has_role('admin')
        and private.is_test_account(inspections.requested_by) = private.is_test_account((select auth.uid()))
      )
      or (
        inspections.inspector_id = (select auth.uid())
        and (select private.is_current_inspector())
        and (
          (storage.foldername(objects.name))[2] = 'question'
          or inspections.status = 'inspector_assigned'
        )
      )
      or private.can_read_report_photo(objects.name)
    );
$$;

comment on function public.readable_inspection_files(text[]) is 'Which of these inspection files the caller may open: an admin of the same account group, the assigned inspector (the signature only before the start), or the client for the photos of their approved report. The Edge Function inspection-file-links signs only these, for at most an hour.';

revoke execute on function public.readable_inspection_files(text[]) from public, anon;
grant execute on function public.readable_inspection_files(text[]) to authenticated;

drop policy "Assigned inspectors and admins read inspection files" on storage.objects;
create policy "Assigned inspectors find the inspection files they delete"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'inspection-media'
    and storage.allow_any_operation(array['object.delete', 'object.delete_many'])
    and exists (
      select 1 from public.inspections
      where inspections.id::text = (storage.foldername(objects.name))[1]
        and inspections.inspector_id = (select auth.uid())
        and (select private.is_current_inspector())
    )
  );

drop policy "Clients read the photos of their approved reports" on storage.objects;
revoke execute on function private.can_read_report_photo(text) from authenticated;
comment on function private.can_read_report_photo(text) is 'Used by readable_inspection_files for the client: only the registered photos of an approved inspection and their thumbnails, never a video or a signature.';

drop policy "Owners can read the PDFs of their online reports" on storage.objects;
