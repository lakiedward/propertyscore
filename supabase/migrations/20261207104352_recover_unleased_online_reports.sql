update public.online_reports
set status = 'failed', error_code = 'generation_abandoned'
where id = '2c61b4d1-24c8-4d9d-aac9-6846254d60cb'
  and number = 18
  and status = 'generating'
  and generation_attempts = 0
  and claim_expires_at is null
  and snapshot_id is null
  and updated_at < now() - interval '15 minutes';

create or replace function private.claim_next_online_report()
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
      and (r.status = 'queued' or r.updated_at < now() - interval '15 minutes')
    order by r.created_at, r.id
    limit 1
    for update skip locked;

    if candidate_id is null then
      return null;
    end if;

    if candidate_attempts >= 3 then
      update public.online_reports
      set status = 'failed', error_code = 'generation_attempts_exhausted', claim_expires_at = null
      where id = candidate_id;
      continue;
    end if;

    update public.online_reports
    set claim_expires_at = now() + interval '15 minutes', generation_attempts = generation_attempts + 1
    where id = candidate_id;

    return candidate_id;
  end loop;
end;
$$;
