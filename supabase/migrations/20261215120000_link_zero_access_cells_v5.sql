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
        v.params || jsonb_build_object('calibration', '{
          "safety": {"neutral": 50, "full_at": 63},
          "accessibility": {"full_at": 63},
          "fifteen_minute": {"full_at": 87},
          "green": {"full_at": 77},
          "noise": {"full_at": 83},
          "air": {"full_at": 78},
          "health": {"full_at": 93}
        }'::jsonb),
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
