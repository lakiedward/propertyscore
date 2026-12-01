create or replace function private.fail_score_snapshot(p_snapshot_id uuid, p_error_code text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('propertyscore.snapshot') & 2147483647, 0);

  update public.score_snapshots
  set status = 'failed',
      finished_at = now(),
      error_code = left(coalesce(nullif(p_error_code, ''), 'unknown'), 80)
  where id = p_snapshot_id and status = 'building';
end;
$$;

revoke execute on function private.fail_score_snapshot(uuid, text) from public, anon, authenticated;
