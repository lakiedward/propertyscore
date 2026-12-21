update public.scoring_versions
set is_active = false
where kind = 'online' and label = 'v5' and is_active;

insert into public.scoring_versions (kind, label, weights, params, is_active, activated_at, created_by)
select
  'online',
  'v6',
  v.weights,
  jsonb_set(
    jsonb_set(
      jsonb_set(
        v.params,
        '{fifteen_minute,categories}',
        (
          select jsonb_agg(
            case
              when elem.cat ->> 'key' = 'school'
              then elem.cat || '{"exclude_name_pattern": "^(liceul|colegiul|seminarul)"}'::jsonb
              else elem.cat
            end
            order by elem.ord
          )
          from jsonb_array_elements(v.params #> '{fifteen_minute,categories}') with ordinality as elem(cat, ord)
        )
      ),
      '{noise,proxy_ref_db,runway}',
      '85'::jsonb
    ),
    '{industry,suspect_weight_factor}',
    '0.5'::jsonb
  ),
  true,
  now(),
  null
from public.scoring_versions v
where v.kind = 'online' and v.label = 'v5';

drop function private.industrial_sites_near(extensions.geography, smallint, text, integer);

create function private.industrial_sites_near(
  p_location extensions.geography,
  p_reporting_year smallint,
  p_source_version text,
  p_radius_m integer
)
returns table (
  site_id uuid,
  name text,
  sector_code text,
  impact_codes text[],
  is_top_emitter boolean,
  has_air_releases boolean,
  coordinate_status text,
  reporting_year smallint,
  distance_m double precision,
  bearing_deg double precision,
  longitude double precision,
  latitude double precision
)
language sql
stable
set search_path = ''
as $$
  select
    s.id,
    s.name,
    s.sector_code,
    s.impact_codes,
    s.is_top_emitter,
    s.air_releases <> '{}'::jsonb,
    s.coordinate_status,
    s.reporting_year,
    extensions.st_distance(p_location, s.location),
    degrees(extensions.st_azimuth(p_location, s.location)),
    extensions.st_x(s.location::extensions.geometry),
    extensions.st_y(s.location::extensions.geometry)
  from private.industrial_sites s
  where s.reporting_year = p_reporting_year
    and s.source_version = p_source_version
    and extensions.st_dwithin(p_location, s.location, p_radius_m)
  order by 9, s.id;
$$;
