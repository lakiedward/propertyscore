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
      (coalesce(target.inspector_id = (select auth.uid()), false) and (select private.is_current_inspector()))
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
