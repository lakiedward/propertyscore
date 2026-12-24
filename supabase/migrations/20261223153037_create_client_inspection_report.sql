create function private.can_read_report_photo(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.inspection_media
    join public.inspections on inspections.id = inspection_media.inspection_id
    where inspection_media.path in (p_path, regexp_replace(p_path, '-thumb\.webp$', '.webp'))
      and inspection_media.kind = 'photo'
      and split_part(p_path, '/', 2) = 'question'
      and inspections.requested_by = (select auth.uid())
      and inspections.status = 'book_ready'
  );
$$;

comment on function private.can_read_report_photo(text) is 'Used by the storage policy of the client: only the registered photos of an approved inspection and their thumbnails, never a video or a signature.';

revoke execute on function private.can_read_report_photo(text) from public, anon;
grant execute on function private.can_read_report_photo(text) to authenticated;

create policy "Clients read the photos of their approved reports"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'inspection-media'
    and private.can_read_report_photo(objects.name)
  );

create function public.my_inspection_report(p_inspection_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  select * into target from public.inspections
  where id = p_inspection_id and requested_by = (select auth.uid()) and status = 'book_ready';
  if target.id is null then
    raise exception using errcode = 'P0001', message = 'inspection_not_found';
  end if;

  return jsonb_build_object(
    'id', target.id,
    'number', target.number,
    'visited_at', coalesce(target.started_at, target.starts_at),
    'inspector_name', (select full_name from public.profiles where id = target.inspector_id),
    'score', target.score,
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
    'categories', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', category.id,
            'name_ro', category.name_ro,
            'name_en', category.name_en,
            'icon', category.icon,
            'score', (
              select (frozen ->> 'score')::numeric
              from jsonb_array_elements(target.category_scores) as frozen
              where frozen ->> 'key' = category.key
            ),
            'questions', (
              select coalesce(
                jsonb_agg(
                  jsonb_build_object(
                    'id', question.id,
                    'text_ro', question.text_ro,
                    'text_en', question.text_en,
                    'answer', answer.answer,
                    'note', nullif(btrim(answer.note), ''),
                    'photos', (
                      select coalesce(
                        jsonb_agg(
                          jsonb_build_object('id', media.id, 'path', media.path, 'thumbnail_path', thumbnail.name)
                          order by media.created_at, media.id
                        ),
                        '[]'
                      )
                      from public.inspection_media as media
                      left join storage.objects as thumbnail
                        on thumbnail.bucket_id = 'inspection-media'
                        and media.path like '%.webp'
                        and thumbnail.name = regexp_replace(media.path, '\.webp$', '-thumb.webp')
                      where media.inspection_id = target.id
                        and media.question_id = question.id
                        and media.kind = 'photo'
                    )
                  )
                  order by question.position
                ),
                '[]'
              )
              from public.inspection_form_questions as question
              left join public.inspection_answers as answer
                on answer.question_id = question.id and answer.inspection_id = target.id
              where question.category_id = category.id
            )
          )
          order by category.position
        ),
        '[]'
      )
      from public.inspection_form_categories as category
      where category.form_version_id = target.form_version_id
    ),
    'consent', (
      select jsonb_build_object(
          'signed_at', consent.signed_at,
          'signer_role', consent.signer_role,
          'is_signed_by_client', signer.is_client,
          'language', case when signer.is_client then consent.language end,
          'signer_name', case when signer.is_client then consent.signer_name end,
          'sections', case when signer.is_client then consent.sections_snapshot end
        )
      from public.inspection_consents as consent
      cross join lateral (
        select target.access_mode = 'self'
          and lower(btrim(consent.signer_name)) = lower(btrim(target.access_name)) as is_client
      ) as signer
      where consent.inspection_id = target.id
    )
  );
end;
$$;

comment on function public.my_inspection_report(uuid) is 'The report of an approved inspection for the client who requested it. Before the approval, and for anyone else, it answers inspection_not_found. Videos, the signature file, the review and the approver are never included; when somebody else signed the consent, only its date and the role of the signer are.';

revoke execute on function public.my_inspection_report(uuid) from public, anon;
grant execute on function public.my_inspection_report(uuid) to authenticated;
