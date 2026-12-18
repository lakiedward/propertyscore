create function private.owned_smart_check_listing(p_listing_id uuid)
returns public.listings
language plpgsql
stable
set search_path = ''
as $$
declare
  item public.listings;
begin
  select l.* into item
  from public.listings l
  where l.id = p_listing_id and l.owner_id = auth.uid()
    and private.is_public_listing(l.id)
    and l.revision_of is null
    and not exists (select from public.listings rev where rev.revision_of = l.id);

  if not found then
    raise exception using errcode = '42501', message = 'listing_unavailable';
  end if;
  return item;
end;
$$;

revoke all on function private.owned_smart_check_listing(uuid) from public, anon, authenticated, service_role;

create function public.get_listing_smart_check(p_listing_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  item public.listings := private.owned_smart_check_listing(p_listing_id);
  reports jsonb;
begin
  select jsonb_agg(jsonb_build_object('id', r.id, 'number', r.number, 'generated_at', r.generated_at)
                   order by r.generated_at desc, r.id)
  into reports
  from public.online_reports r
  where r.owner_id = item.owner_id and r.status = 'ready'
    and r.overall_score is not null and r.generated_at is not null and r.result <> '{}'::jsonb
    and r.latitude = item.latitude and r.longitude = item.longitude;

  return jsonb_build_object(
    'id', item.id, 'title', item.title, 'street_label', item.street_label, 'city', item.city,
    'latitude', item.latitude, 'longitude', item.longitude, 'updated_at', item.updated_at,
    'has_smart_check', private.has_smart_check(item.id), 'reports', coalesce(reports, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_listing_smart_check(uuid) from public, anon;
grant execute on function public.get_listing_smart_check(uuid) to authenticated;

create function public.create_listing_online_report(
  p_listing_id uuid,
  p_listing_updated_at timestamptz,
  p_locale text,
  p_declared_rooms smallint default null,
  p_declared_area_m2 numeric default null,
  p_declared_floor smallint default null,
  p_declared_building_floors smallint default null,
  p_declared_has_elevator boolean default null,
  p_declared_construction_year smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  item public.listings;
begin
  perform 1 from public.listings where id = p_listing_id and owner_id = auth.uid() for update;
  if not found then
    raise exception using errcode = '42501', message = 'listing_unavailable';
  end if;

  item := private.owned_smart_check_listing(p_listing_id);
  if item.updated_at is distinct from p_listing_updated_at then
    raise exception using errcode = 'P0001', message = 'listing_changed';
  end if;

  return public.create_online_report(
    item.street_label || ', ' || item.city, item.latitude, item.longitude, p_locale,
    p_declared_rooms, p_declared_area_m2, p_declared_floor, p_declared_building_floors,
    p_declared_has_elevator, p_declared_construction_year
  );
end;
$$;

revoke all on function public.create_listing_online_report from public, anon;
grant execute on function public.create_listing_online_report to authenticated;

create or replace function public.set_listing_smart_check(
  p_listing_id uuid,
  p_report_id uuid default null,
  p_publish_existence boolean default null,
  p_listing_updated_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  listing_version timestamptz;
begin
  select updated_at into listing_version from public.listings
  where id = p_listing_id and owner_id = caller for update;
  if not found then
    raise exception using errcode = '42501', message = 'listing_unavailable';
  end if;

  if p_publish_existence is false then
    delete from private.listing_smart_checks where listing_id = p_listing_id;
    return;
  end if;

  perform 1 from public.online_reports where id = p_report_id and owner_id = caller for update;
  if not found or p_publish_existence is not true or listing_version is distinct from p_listing_updated_at then
    raise exception using errcode = '42501', message = 'confirmation_unavailable';
  end if;

  insert into private.listing_smart_checks(listing_id, report_id)
  values (p_listing_id, p_report_id)
  on conflict (listing_id) do update set report_id = excluded.report_id;

  if not private.has_smart_check(p_listing_id) then
    raise exception using errcode = '42501', message = 'confirmation_unavailable';
  end if;
end;
$$;
