-- Smart Check formula v4: parks from 0.2 ha count as nearby small parks in the green score (c3),
-- so a 0.2 ha park 300 m away scores like a 0.5 ha park. Everything else is copied from v3.
-- Existing snapshots and reports keep v3; the new value applies from the next snapshot.
update public.scoring_versions
set is_active = false
where kind = 'online' and label = 'v3' and is_active;

insert into public.scoring_versions (kind, label, weights, params, is_active, activated_at, created_by)
select
  'online',
  'v4',
  v.weights,
  jsonb_set(v.params, '{green,small_min_ha}', '0.2'::jsonb),
  true,
  now(),
  null
from public.scoring_versions v
where v.kind = 'online' and v.label = 'v3';
