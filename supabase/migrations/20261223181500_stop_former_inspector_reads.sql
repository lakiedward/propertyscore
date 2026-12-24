create function private.is_current_inspector()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('inspector') and private.is_active_inspector((select auth.uid()));
$$;

comment on function private.is_current_inspector() is 'Whether the caller is an inspector now, not only in a token issued before they were blocked or lost the role.';

revoke execute on function private.is_current_inspector() from public, anon;
grant execute on function private.is_current_inspector() to authenticated;

alter policy "Clients read their inspections, inspectors their assigned ones and admins every one" on public.inspections
using (
  (select auth.uid()) = requested_by
  or (
    (select auth.uid()) = inspector_id
    and (select private.is_current_inspector())
  )
  or (
    coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
    and private.is_test_account(requested_by) = (select private.is_test_account(auth.uid()))
  )
);

alter policy "Assigned inspectors and admins read the signed consent" on public.inspection_consents
using (
  exists (
    select 1 from public.inspections
    where inspections.id = inspection_consents.inspection_id
      and (
        coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
        or (
          inspections.inspector_id = (select auth.uid())
          and (select private.is_current_inspector())
        )
      )
  )
);

alter policy "Assigned inspectors and admins read the answers" on public.inspection_answers
using (
  exists (
    select 1 from public.inspections
    where inspections.id = inspection_answers.inspection_id
      and (
        coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
        or (
          inspections.inspector_id = (select auth.uid())
          and (select private.is_current_inspector())
        )
      )
  )
);

alter policy "Assigned inspectors and admins read the media" on public.inspection_media
using (
  exists (
    select 1 from public.inspections
    where inspections.id = inspection_media.inspection_id
      and (
        coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
        or (
          inspections.inspector_id = (select auth.uid())
          and (select private.is_current_inspector())
        )
      )
  )
);

alter policy "Assigned inspectors and admins read the review notes" on public.inspection_review_notes
using (
  exists (
    select 1 from public.inspections
    where inspections.id = inspection_review_notes.inspection_id
      and (
        coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
        or (
          inspections.inspector_id = (select auth.uid())
          and (select private.is_current_inspector())
        )
      )
  )
);

alter policy "Admins read every consent version and inspectors read the published and archived ones" on public.consent_versions
using (
  coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
  or (
    (select private.is_current_inspector())
    and status <> 'draft'
  )
);

alter policy "Admins read every form version and inspectors read the published and archived ones" on public.inspection_form_versions
using (
  coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
  or (
    (select private.is_current_inspector())
    and status <> 'draft'
  )
);

alter policy "Assigned inspectors and admins read inspection files" on storage.objects
using (
  bucket_id = 'inspection-media'
  and exists (
    select 1 from public.inspections
    where inspections.id::text = (storage.foldername(objects.name))[1]
      and (
        coalesce(((select auth.jwt()) -> 'user_roles') ? 'admin', false)
        or (
          inspections.inspector_id = (select auth.uid())
          and (select private.is_current_inspector())
          and (
            (storage.foldername(objects.name))[2] = 'question'
            or inspections.status = 'inspector_assigned'
          )
        )
      )
  )
);

create or replace function public.inspection_progress(p_inspection_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  select * into target from public.inspections where id = p_inspection_id;
  if target.id is null
    or not (
      (target.inspector_id = (select auth.uid()) and (select private.is_current_inspector()))
      or (
        private.has_role('admin')
        and private.is_test_account(target.requested_by) = (select private.is_test_account(auth.uid()))
      )
    ) then
    raise exception using errcode = 'P0001', message = 'inspection_not_found';
  end if;

  return jsonb_build_object(
    'answered', coalesce((select sum(answered) from private.inspection_category_scores(p_inspection_id)), 0),
    'total', coalesce((select sum(total) from private.inspection_category_scores(p_inspection_id)), 0),
    'photos', (select count(*) from public.inspection_media where inspection_id = p_inspection_id and kind = 'photo'),
    'videos', (select count(*) from public.inspection_media where inspection_id = p_inspection_id and kind = 'video'),
    'missing_media', coalesce(private.inspection_missing_media(p_inspection_id), 0),
    'score', private.inspection_total_score(p_inspection_id),
    'categories', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'category_id', scores.category_id,
            'answered', scores.answered,
            'total', scores.total,
            'score', round(scores.score, 1)
          )
        )
        from private.inspection_category_scores(p_inspection_id) as scores
      ),
      '[]'::jsonb
    )
  );
end;
$$;

create or replace function public.inspector_agenda(p_from timestamptz, p_to timestamptz)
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
    and (select private.is_current_inspector())
    and inspections.status <> 'cancelled'
    and (
      (inspections.starts_at < p_to and inspections.ends_at > p_from)
      or private.accepts_inspection_work(inspections)
    )
  order by inspections.starts_at;
$$;

create or replace function public.inspector_workspace(p_inspection_id uuid)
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
    and (select private.is_current_inspector())
    and inspections.status <> 'cancelled';
$$;

create or replace function public.inspector_history(p_limit integer default 20, p_offset integer default 0)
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
    and (select private.is_current_inspector())
    and inspections.review_status <> 'not_submitted'
  order by inspections.submitted_at desc, inspections.number desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
