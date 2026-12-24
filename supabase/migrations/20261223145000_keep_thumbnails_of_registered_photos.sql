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
