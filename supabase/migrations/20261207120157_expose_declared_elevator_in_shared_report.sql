drop function public.resolve_report_share_link(uuid, text);

create function public.resolve_report_share_link(p_report_id uuid, p_token text)
returns table (
  id uuid,
  number bigint,
  status public.online_report_status,
  address_text text,
  latitude double precision,
  longitude double precision,
  declared_rooms smallint,
  declared_area_m2 numeric,
  declared_floor smallint,
  declared_building_floors smallint,
  declared_has_elevator boolean,
  declared_construction_year smallint,
  overall_score smallint,
  result jsonb,
  created_at timestamptz,
  generated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id, r.number, r.status, r.address_text, r.latitude, r.longitude,
    r.declared_rooms, r.declared_area_m2, r.declared_floor, r.declared_building_floors,
    r.declared_has_elevator, r.declared_construction_year, r.overall_score, r.result,
    r.created_at, r.generated_at
  from public.report_share_links l
  join public.online_reports r on r.id = l.online_report_id
  where p_token ~ '^[0-9a-f]{48}$'
    and l.token_hash = extensions.digest(p_token, 'sha256')
    and l.online_report_id = p_report_id
    and l.revoked_at is null
    and (l.expires_at is null or l.expires_at > now())
    and r.status = 'ready';
$$;

revoke all on function public.resolve_report_share_link(uuid, text) from public;
grant execute on function public.resolve_report_share_link(uuid, text) to anon, authenticated;
