alter table public.online_reports
  add column retry_after timestamptz,
  add column last_error_code text check (last_error_code ~ '^[a-z][a-z0-9_]{2,79}$'),
  add column last_error_at timestamptz,
  add column admin_retried_at timestamptz,
  add column admin_retried_by uuid references auth.users (id) on delete set null;

create index online_reports_admin_retried_by_idx on public.online_reports (admin_retried_by);

grant update (retry_after, last_error_code, last_error_at)
  on public.online_reports to smart_check_report_worker;

create function private.is_permanent_report_error(p_code text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_code in (
    'report_not_found', 'invalid_report_id', 'report_input_invalid',
    'report_owner_not_found', 'outside_coverage', 'report_already_ready'
  );
$$;

create function private.retry_or_fail_online_report(
  p_report_id uuid,
  p_error_code text,
  p_generation_attempt smallint,
  p_claim_id uuid
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_code text := coalesce(nullif(p_error_code, ''), 'unknown');
  v_failed boolean := p_generation_attempt >= 3 or private.is_permanent_report_error(v_code);
begin
  update public.online_reports
  set
    status = case when v_failed then 'failed'::public.online_report_status else 'queued' end,
    error_code = case when v_failed then v_code end,
    claim_expires_at = null,
    generation_claim_id = null,
    snapshot_id = null,
    retry_after = case
      when v_failed then null
      when p_generation_attempt = 1 then now() + interval '2 minutes'
      else now() + interval '10 minutes'
    end,
    last_error_code = v_code,
    last_error_at = now()
  where id = p_report_id
    and status in ('queued', 'generating')
    and claim_expires_at is not null
    and generation_claim_id is not distinct from p_claim_id
    and generation_attempts = p_generation_attempt
    and generation_attempts > 0;

  if not found then
    return 'unchanged';
  end if;

  return case when v_failed then 'failed' else 'requeued' end;
end;
$$;

revoke all on function private.is_permanent_report_error(text),
  private.retry_or_fail_online_report(uuid, text, smallint, uuid)
  from public, anon, authenticated, service_role;

grant execute on function private.is_permanent_report_error(text),
  private.retry_or_fail_online_report(uuid, text, smallint, uuid)
  to smart_check_report_worker;

create or replace function private.fail_online_report(p_report_id uuid, p_error_code text, p_claim_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.online_reports
  set status = 'failed', error_code = coalesce(nullif(p_error_code, ''), 'unknown'),
      last_error_code = coalesce(nullif(p_error_code, ''), 'unknown'), last_error_at = now(),
      generation_claim_id = null, claim_expires_at = null, retry_after = null
  where id = p_report_id and status <> 'ready'
    and (p_claim_id is not null or (status <> 'failed' and retry_after is null))
    and generation_claim_id is not distinct from p_claim_id;
$$;

create or replace function private.claim_next_online_report(p_claim_id uuid)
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
      and (r.retry_after is null or r.retry_after <= now())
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
      set status = 'failed', error_code = coalesce(last_error_code, 'generation_attempts_exhausted'),
          claim_expires_at = null, generation_claim_id = null, retry_after = null
      where id = candidate_id;
      continue;
    end if;

    update public.online_reports
    set claim_expires_at = now() + interval '15 minutes', generation_attempts = generation_attempts + 1,
        generation_claim_id = p_claim_id, retry_after = null
    where id = candidate_id;

    return candidate_id;
  end loop;
end;
$$;

create or replace function private.complete_online_report(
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
    retry_after = null,
    last_error_code = null,
    last_error_at = null,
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
