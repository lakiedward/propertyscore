-- v5 = v4 plus two walking-link rules for cells that sit next to a stop but reach none of them:
--   walk_link: residential cell centres may walk up to 250 m along private alleys to the public network
--              (150 m elsewhere; the street search radius stays 150 m).
--   origin_fallback: a cell with access 0 and a served stop within 200 m in a straight line also starts
--              from its 3 nearest streets within 150 m, paying 1.3 x the straight-line distance on foot.
--   green.walk_candidates (item 53): a cell or an address routes its 5 nearest parks per size, then, while
--              the shortest walk is past full points (300 m small, 1000 m large), the next parks closer in a
--              straight line than that walk + 100 m, up to 25 per size. The address scores the shortest walk.
-- Snapshots on v3/v4 keep routing exactly as before because their params lack these keys.
update public.scoring_versions
set is_active = false
where kind = 'online' and label = 'v4' and is_active;

insert into public.scoring_versions (kind, label, weights, params, is_active, activated_at, created_by)
select
  'online',
  'v5',
  v.weights,
  jsonb_set(
    jsonb_set(
      jsonb_set(
        v.params,
        '{green,walk_candidates}',
        '{"first": 5, "margin_m": 100, "max": 25}'::jsonb
      ),
      '{accessibility,walk_link}',
      '{"snap_max_m": 150, "private_max_m": 150, "private_max_m_residential": 250}'::jsonb
    ),
    '{accessibility,origin_fallback}',
    '{"stop_within_m": 200, "streets": 3, "max_m": 150, "detour_factor": 1.3}'::jsonb
  ),
  true,
  now(),
  null
from public.scoring_versions v
where v.kind = 'online' and v.label = 'v4';
