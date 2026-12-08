alter policy "Owners can read their online reports" on public.online_reports
  rename to "Owners and admins in the same account group can read online reports";

alter policy "Owners and admins in the same account group can read online reports" on public.online_reports
  using (
    (select auth.uid()) = owner_id
    or (
      (select private.has_role('admin'))
      and private.is_test_account(owner_id) = (select private.is_test_account((select auth.uid())))
    )
  );

create index online_reports_created_at_id_idx on public.online_reports (created_at desc, id desc);

create table private.online_report_retry_actors (
  report_id uuid primary key references public.online_reports (id) on delete cascade,
  admin_id uuid not null references auth.users (id) on delete cascade
);

alter table private.online_report_retry_actors enable row level security;
revoke all on private.online_report_retry_actors from public, anon, authenticated, service_role;

create index online_report_retry_actors_admin_id_idx on private.online_report_retry_actors (admin_id);

insert into private.online_report_retry_actors (report_id, admin_id)
select id, admin_retried_by from public.online_reports where admin_retried_by is not null;

alter table public.online_reports drop column admin_retried_by;

create function private.online_report_is_stuck(
  p_status public.online_report_status,
  p_updated_at timestamptz,
  p_claim_expires_at timestamptz,
  p_retry_after timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_updated_at < now() - interval '30 minutes'
    and (p_claim_expires_at is null or p_claim_expires_at <= now())
    and (p_status = 'generating' or (p_status = 'queued' and p_retry_after is null));
$$;

revoke all on function private.online_report_is_stuck(public.online_report_status, timestamptz, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

create function private.online_report_can_retry(
  p_status public.online_report_status,
  p_is_stuck boolean,
  p_claim_expires_at timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (p_claim_expires_at is null or p_claim_expires_at <= now())
    and (p_status = 'failed' or p_is_stuck);
$$;

revoke all on function private.online_report_can_retry(public.online_report_status, boolean, timestamptz)
  from public, anon, authenticated, service_role;

create function public.admin_list_online_reports(
  p_status text default 'attention',
  p_search text default null,
  p_before timestamptz default null,
  p_limit integer default 50,
  p_before_id uuid default null
)
returns table (
  id uuid,
  number bigint,
  status public.online_report_status,
  is_stuck boolean,
  is_retrying boolean,
  can_retry boolean,
  error_code text,
  last_error_code text,
  last_error_at timestamptz,
  generation_attempts smallint,
  address_text text,
  city_name text,
  owner_email text,
  overall_score smallint,
  created_at timestamptz,
  updated_at timestamptz,
  generated_at timestamptz,
  admin_retried_at timestamptz,
  admin_retried_by uuid,
  admin_retried_by_email text,
  snapshot_id uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  caller_is_test boolean;
  search_term text := lower(left(btrim(coalesce(p_search, '')), 100));
begin
  if caller is null or not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  caller_is_test := private.is_test_account(caller);

  return query
  select
    r.id, r.number, r.status, state.is_stuck, state.is_retrying,
    private.online_report_can_retry(r.status, state.is_stuck, r.claim_expires_at), r.error_code, r.last_error_code,
    r.last_error_at, r.generation_attempts, r.address_text, cities.name, owner.email::text,
    r.overall_score, r.created_at, r.updated_at, r.generated_at, r.admin_retried_at,
    retried_by.id, retried_by.email::text, r.snapshot_id
  from public.online_reports r
  join public.cities on cities.id = r.city_id
  join auth.users as owner on owner.id = r.owner_id
  left join private.online_report_retry_actors as retry_actor on retry_actor.report_id = r.id
  left join auth.users as retried_by on retried_by.id = retry_actor.admin_id
    and private.is_test_account(retried_by.id) = caller_is_test
  cross join lateral (
    select private.online_report_is_stuck(r.status, r.updated_at, r.claim_expires_at, r.retry_after) as is_stuck,
      r.status = 'queued' and r.retry_after is not null as is_retrying
  ) as state
  where private.is_test_account(r.owner_id) = caller_is_test
    and (
      p_status = 'all'
      or (p_status = 'attention' and (r.status = 'failed' or state.is_stuck or state.is_retrying))
      or r.status::text = p_status
    )
    and (
      search_term = ''
      or r.number::text = ltrim(search_term, '#')
      or strpos(lower(r.address_text), search_term) > 0
      or strpos(lower(owner.email), search_term) > 0
    )
    and (
      p_before is null or r.created_at < p_before
      or (r.created_at = p_before and r.id < p_before_id)
    )
  order by r.created_at desc, r.id desc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
end;
$$;

create function public.admin_online_report_counts()
returns table (attention bigint, queued bigint, generating bigint, failed bigint, ready bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  caller_is_test boolean;
begin
  if caller is null or not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  caller_is_test := private.is_test_account(caller);

  return query
  select
    count(*) filter (
      where (r.status = 'failed' and coalesce(r.last_error_at, r.updated_at) >= now() - interval '30 days')
        or private.online_report_is_stuck(r.status, r.updated_at, r.claim_expires_at, r.retry_after)
    ),
    count(*) filter (where r.status = 'queued'),
    count(*) filter (where r.status = 'generating'),
    count(*) filter (where r.status = 'failed'),
    count(*) filter (where r.status = 'ready')
  from public.online_reports r
  where private.is_test_account(r.owner_id) = caller_is_test;
end;
$$;

create function public.admin_retry_online_report(p_report_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  target public.online_reports;
  preserved_code text;
  preserved_at timestamptz;
begin
  if caller is null or not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;

  perform pg_advisory_xact_lock_shared(hashtext('propertyscore_test_account_scope'));
  select r.* into target from public.online_reports r where r.id = p_report_id for no key update;
  if not found then
    raise exception using errcode = 'P0001', message = 'report_not_retryable';
  end if;
  perform private.require_same_account_scope(target.owner_id);

  if not private.online_report_can_retry(
    target.status,
    private.online_report_is_stuck(target.status, target.updated_at, target.claim_expires_at, target.retry_after),
    target.claim_expires_at
  ) then
    raise exception using errcode = 'P0001', message = 'report_not_retryable';
  end if;

  select candidate.code, candidate.occurred_at into preserved_code, preserved_at
  from (values
    (target.last_error_code, target.last_error_at, false),
    (target.error_code, target.updated_at, true)
  ) as candidate(code, occurred_at, is_terminal)
  where candidate.code is not null
    and (not candidate.is_terminal or target.error_code is distinct from target.last_error_code or target.last_error_at is null)
  order by candidate.code in ('generation_attempts_exhausted', 'unknown'),
    candidate.occurred_at desc nulls last, candidate.is_terminal desc
  limit 1;

  update public.online_reports
  set status = 'queued', error_code = null, generation_attempts = 0, retry_after = null,
      claim_expires_at = null, generation_claim_id = null, snapshot_id = null,
      admin_retried_at = now(), last_error_code = preserved_code, last_error_at = preserved_at
  where id = target.id;

  insert into private.online_report_retry_actors (report_id, admin_id)
  values (target.id, caller)
  on conflict (report_id) do update set admin_id = excluded.admin_id;

  perform pg_notify('online_report_queued', target.id::text);
end;
$$;

revoke all on function public.admin_list_online_reports(text, text, timestamptz, integer, uuid),
  public.admin_online_report_counts(), public.admin_retry_online_report(uuid) from public, anon, authenticated, service_role;

grant execute on function public.admin_list_online_reports(text, text, timestamptz, integer, uuid),
  public.admin_online_report_counts(), public.admin_retry_online_report(uuid) to authenticated;
