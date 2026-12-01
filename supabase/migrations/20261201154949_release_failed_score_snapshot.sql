update public.score_snapshots
set routing_pending = false
where id = 'ee5c57a9-36bf-40b8-9474-251078dfaa48'
  and status = 'failed'
  and routing_pending
  and not uses_worker_lock;
