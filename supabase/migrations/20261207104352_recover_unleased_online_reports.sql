update public.online_reports
set status = 'failed', error_code = 'generation_abandoned'
where id = '2c61b4d1-24c8-4d9d-aac9-6846254d60cb'
  and number = 18
  and status = 'generating'
  and generation_attempts = 0
  and claim_expires_at is null
  and snapshot_id is null
  and updated_at < now() - interval '15 minutes';

alter table public.online_reports
  add column generation_claim_id uuid,
  add constraint online_reports_claim_has_expiry
    check (generation_claim_id is null or claim_expires_at is not null);

grant update (generation_claim_id) on public.online_reports to smart_check_report_worker;

create function private.claim_next_online_report(p_claim_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  candidate_id uuid;
  candidate_attempts smallint;
begin
  loop
    candidate_id := null;

    select r.id, r.generation_attempts into candidate_id, candidate_attempts
    from public.online_reports r
    where r.status in ('queued', 'generating')
      and (r.claim_expires_at is null or r.claim_expires_at < now())
      and (r.status = 'queued' or (
        r.updated_at < now() - interval '15 minutes'
        and (r.claim_expires_at is not null or p_claim_id is not null)
      ))
    order by r.created_at, r.id
    limit 1
    for update skip locked;

    if candidate_id is null then
      return null;
    end if;

    if candidate_attempts >= 3 then
      update public.online_reports
      set status = 'failed', error_code = 'generation_attempts_exhausted',
          claim_expires_at = null, generation_claim_id = null
      where id = candidate_id;
      continue;
    end if;

    update public.online_reports
    set claim_expires_at = now() + interval '15 minutes', generation_attempts = generation_attempts + 1,
        generation_claim_id = p_claim_id
    where id = candidate_id;

    return candidate_id;
  end loop;
end;
$$;

create function private.begin_online_report(p_report_id uuid, p_claim_id uuid)
returns table (snapshot_id uuid, cell_id uuid, city_slug text, latitude double precision, longitude double precision)
language plpgsql
set search_path = ''
as $$
declare
  v_report public.online_reports%rowtype;
  v_snapshot_id uuid;
  v_cell_id uuid;
  v_city_slug text;
begin
  select r.* into v_report
  from public.online_reports r
  where r.id = p_report_id
  for update;

  if v_report.id is null then
    raise exception using errcode = 'P0001', message = 'report_not_found';
  end if;

  if v_report.status = 'ready' then
    raise exception using errcode = 'P0001', message = 'report_already_ready';
  end if;

  if v_report.generation_claim_id is distinct from p_claim_id
    or (p_claim_id is not null and v_report.claim_expires_at <= now()) then
    raise exception using errcode = 'P0001', message = 'report_claim_lost';
  end if;

  if v_report.status = 'generating'
    and v_report.updated_at > now() - interval '15 minutes'
    and (v_report.claim_expires_at is null or v_report.claim_expires_at <= now()) then
    raise exception using errcode = 'P0001', message = 'report_in_progress';
  end if;

  v_snapshot_id := private.current_score_snapshot_id();
  if v_snapshot_id is null then
    raise exception using errcode = 'P0001', message = 'no_ready_snapshot';
  end if;

  select g.id, c.slug into v_cell_id, v_city_slug
  from public.score_snapshots s
  join public.scoring_versions v on v.id = s.scoring_version_id
  join private.grid_cells g
    on g.size_m = (v.params ->> 'cell_size_m')::integer
    and g.city_id = v_report.city_id
    and extensions.st_intersects(g.geometry, v_report.location)
  join private.cell_scores cs on cs.snapshot_id = s.id and cs.cell_id = g.id
  join public.cities c on c.id = g.city_id
  where s.id = v_snapshot_id
  order by g.cell_key
  limit 1;

  if v_cell_id is null then
    raise exception using errcode = 'P0001', message = 'outside_coverage';
  end if;

  update public.online_reports
  set status = 'generating', error_code = null
  where id = p_report_id;

  return query
  select v_snapshot_id, v_cell_id, v_city_slug, v_report.latitude, v_report.longitude;
end;
$$;

create function private.complete_online_report(
  p_report_id uuid,
  p_snapshot_id uuid,
  p_cell_id uuid,
  p_sections jsonb,
  p_scores jsonb,
  p_claim_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_summary jsonb;
begin
  if jsonb_typeof(p_sections) is distinct from 'object' then
    raise exception using errcode = 'P0001', message = 'report_sections_invalid';
  end if;

  if p_scores is not null and (
    jsonb_typeof(p_scores -> 'categories') is distinct from 'object'
    or coalesce(jsonb_typeof(p_scores -> 'overall') in ('number', 'null'), false) is false
  ) then
    raise exception using errcode = 'P0001', message = 'report_scores_invalid';
  end if;

  v_summary := private.summarize_report_zone(p_snapshot_id, p_cell_id, p_scores);
  if v_summary is null then
    raise exception using errcode = 'P0001', message = 'report_cell_not_scored';
  end if;

  update public.online_reports r
  set
    status = 'ready',
    snapshot_id = p_snapshot_id,
    scoring_version_id = s.scoring_version_id,
    overall_score = (v_summary -> 'zone' ->> 'score')::smallint,
    category_scores = (
      select coalesce(jsonb_object_agg(entry.key, entry.value -> 'score'), '{}'::jsonb)
      from jsonb_each(v_summary -> 'categories') as entry (key, value)
    ),
    result = p_sections || v_summary,
    error_code = null,
    generation_claim_id = null,
    claim_expires_at = case when p_claim_id is null then r.claim_expires_at end,
    generated_at = now()
  from public.score_snapshots s
  where r.id = p_report_id and s.id = p_snapshot_id and r.status = 'generating'
    and r.generation_claim_id is not distinct from p_claim_id
    and (p_claim_id is null or r.claim_expires_at > now());

  if not found then
    raise exception using errcode = 'P0001', message = case when p_claim_id is null
      then 'report_not_generating' else 'report_claim_lost' end;
  end if;
end;
$$;

create function private.claim_direct_online_report(p_report_id uuid, p_claim_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_report public.online_reports%rowtype;
begin
  select r.* into v_report from public.online_reports r where r.id = p_report_id for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'report_not_found';
  end if;

  if v_report.status = 'ready' then
    raise exception using errcode = 'P0001', message = 'report_already_ready';
  end if;

  if v_report.claim_expires_at > now() or (
    v_report.status = 'generating' and v_report.updated_at > now() - interval '15 minutes'
  ) then
    raise exception using errcode = 'P0001', message = 'report_in_progress';
  end if;

  update public.online_reports
  set generation_claim_id = p_claim_id, claim_expires_at = now() + interval '15 minutes'
  where id = p_report_id;
end;
$$;

create or replace function private.claim_next_online_report()
returns uuid
language sql
set search_path = ''
as $$
  select private.claim_next_online_report(null::uuid);
$$;

create function private.extend_online_report_claim(p_report_id uuid, p_claim_id uuid)
returns boolean
language sql
set search_path = ''
as $$
  with extended as (
    update public.online_reports
    set claim_expires_at = now() + interval '15 minutes'
    where id = p_report_id and status in ('queued', 'generating', 'pending_payment', 'failed')
      and generation_claim_id is not distinct from p_claim_id
      and (claim_expires_at > now() or (
        p_claim_id is null and claim_expires_at is not null and status in ('queued', 'generating')
      ))
    returning id
  )
  select exists (select 1 from extended);
$$;

create or replace function private.extend_online_report_claim(p_report_id uuid)
returns boolean
language sql
set search_path = ''
as $$
  select private.extend_online_report_claim(p_report_id, null::uuid);
$$;

create or replace function private.begin_online_report(p_report_id uuid)
returns table (snapshot_id uuid, cell_id uuid, city_slug text, latitude double precision, longitude double precision)
language sql
set search_path = ''
as $$
  select * from private.begin_online_report(p_report_id, null::uuid);
$$;

create or replace function private.complete_online_report(
  p_report_id uuid,
  p_snapshot_id uuid,
  p_cell_id uuid,
  p_sections jsonb,
  p_scores jsonb default null
)
returns void
language sql
set search_path = ''
as $$
  select private.complete_online_report(p_report_id, p_snapshot_id, p_cell_id, p_sections, p_scores, null::uuid);
$$;

create function private.fail_online_report(p_report_id uuid, p_error_code text, p_claim_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.online_reports
  set status = 'failed', error_code = coalesce(nullif(p_error_code, ''), 'unknown'),
      generation_claim_id = null, claim_expires_at = null
  where id = p_report_id and status <> 'ready'
    and generation_claim_id is not distinct from p_claim_id
    and (p_claim_id is null or claim_expires_at > now());
$$;

create or replace function private.fail_online_report(p_report_id uuid, p_error_code text)
returns void
language sql
set search_path = ''
as $$
  select private.fail_online_report(p_report_id, p_error_code, null::uuid);
$$;

revoke all on function private.claim_next_online_report(uuid), private.claim_direct_online_report(uuid, uuid),
  private.extend_online_report_claim(uuid, uuid), private.begin_online_report(uuid, uuid),
  private.complete_online_report(uuid, uuid, uuid, jsonb, jsonb, uuid),
  private.fail_online_report(uuid, text, uuid) from public, anon, authenticated, service_role;

grant execute on function private.claim_next_online_report(uuid), private.extend_online_report_claim(uuid, uuid),
  private.begin_online_report(uuid, uuid), private.complete_online_report(uuid, uuid, uuid, jsonb, jsonb, uuid),
  private.fail_online_report(uuid, text, uuid) to smart_check_report_worker;
