update public.score_snapshots
set status = 'failed',
    finished_at = now(),
    error_code = 'abandoned'
where id = '33699ef4-1cd4-4db7-94ee-05816d7aa861'
  and status = 'building'
  and not uses_worker_lock
  and not routing_pending;
