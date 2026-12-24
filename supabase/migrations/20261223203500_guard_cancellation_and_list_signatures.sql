drop function public.cancel_inspection(uuid, text);

create function public.cancel_inspection(
  p_inspection_id uuid,
  p_reason text default null,
  p_expected_status public.inspection_status default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  is_admin boolean := private.has_role('admin');
  reason text := private.trim_text(p_reason);
  target public.inspections;
begin
  target := private.lock_inspection(p_inspection_id);
  if caller is null or (target.requested_by <> caller and not is_admin) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  if not (
    (target.status in ('scheduled', 'inspector_assigned') and (target.starts_at > now() or is_admin))
    or (target.status = 'in_progress' and is_admin)
  ) then
    raise exception using errcode = 'P0001', message = 'inspection_locked';
  end if;
  if p_expected_status is not null and target.status <> p_expected_status then
    raise exception using errcode = 'P0001', message = 'inspection_changed';
  end if;
  if reason is null and (target.requested_by <> caller or target.status = 'in_progress') then
    raise exception using errcode = 'P0001', message = 'cancel_reason_required';
  end if;

  perform private.close_inspection(
    target,
    case
      when target.status = 'in_progress' then 'abandoned'
      when target.requested_by = caller then 'client_cancelled'
      else 'cancelled_by_admin'
    end::public.inspection_cancel_code,
    reason,
    jsonb_build_object('by_admin', target.requested_by <> caller)
  );
end;
$$;

comment on function public.cancel_inspection(uuid, text, public.inspection_status) is 'The client cancels a visit before its start and an admin any open one. With p_expected_status, a visit whose status changed since the caller read it is refused.';

revoke execute on function public.cancel_inspection(uuid, text, public.inspection_status) from public, anon;
grant execute on function public.cancel_inspection(uuid, text, public.inspection_status) to authenticated;

create function public.inspection_signature_paths(p_inspection_id uuid)
returns setof text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target public.inspections;
begin
  if not private.is_current_inspector() then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  select * into target from public.inspections where inspections.id = p_inspection_id;
  if target.id is null or target.inspector_id is distinct from (select auth.uid()) then
    raise exception using errcode = 'P0001', message = 'inspection_not_found';
  end if;
  if target.status <> 'inspector_assigned' then
    raise exception using errcode = 'P0001', message = 'inspection_not_startable';
  end if;

  return query
    select objects.name
    from storage.objects
    where objects.bucket_id = 'inspection-media'
      and objects.name like p_inspection_id::text || '/signature/%'
    order by objects.name;
end;
$$;

comment on function public.inspection_signature_paths(uuid) is 'The signature files uploaded before the start, also from another device, so the assigned inspector can delete them through the Storage API before refuse_inspection_consent. It returns paths only and opens no file.';

revoke execute on function public.inspection_signature_paths(uuid) from public, anon;
grant execute on function public.inspection_signature_paths(uuid) to authenticated;
