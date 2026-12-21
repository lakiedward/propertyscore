begin;

create extension if not exists pgtap with schema extensions;

select plan(7);

select results_eq(
  $$ select label from public.scoring_versions where kind = 'online' and is_active $$,
  $$ values ('v6'::text) $$,
  'The active online formula is v6'
);

select results_eq(
  $$ select
       is_active,
       (
         select cat ? 'exclude_name_pattern'
         from jsonb_array_elements(params #> '{fifteen_minute,categories}') cat
         where cat ->> 'key' = 'school'
       ),
       params #> '{noise,proxy_ref_db}' ? 'runway',
       params -> 'industry' ? 'suspect_weight_factor'
     from public.scoring_versions where kind = 'online' and label = 'v5' $$,
  $$ values (false, false, false, false) $$,
  'v5 stays inactive without the v6 keys, so its snapshots and reports stay frozen'
);

select results_eq(
  $$ select
       v6.weights = v5.weights,
       (v6.params - 'fifteen_minute' - 'noise' - 'industry') = (v5.params - 'fifteen_minute' - 'noise' - 'industry'),
       (v6.params -> 'fifteen_minute') - 'categories' = (v5.params -> 'fifteen_minute') - 'categories',
       (v6.params -> 'noise') - 'proxy_ref_db' = (v5.params -> 'noise') - 'proxy_ref_db',
       (v6.params #> '{noise,proxy_ref_db}') - 'runway' = (v5.params #> '{noise,proxy_ref_db}'),
       (v6.params -> 'industry') - 'suspect_weight_factor' = (v5.params -> 'industry')
     from public.scoring_versions v6
     join public.scoring_versions v5 on v5.kind = v6.kind and v5.label = 'v5'
     where v6.kind = 'online' and v6.label = 'v6' $$,
  $$ values (true, true, true, true, true, true) $$,
  'v6 only adds the P8 parameters and keeps every other weight and parameter of v5'
);

select results_eq(
  $$ select cat ->> 'exclude_name_pattern'
     from public.scoring_versions,
       jsonb_array_elements(params #> '{fifteen_minute,categories}') cat
     where kind = 'online' and label = 'v6' and cat ->> 'key' = 'school' $$,
  $$ values ('^(liceul|colegiul|seminarul)'::text) $$,
  'v6 excludes high schools from the fifteen-minute school category'
);

select results_eq(
  $$ select (params #>> '{noise,proxy_ref_db,runway}')::numeric
     from public.scoring_versions where kind = 'online' and label = 'v6' $$,
  $$ values (85::numeric) $$,
  'v6 sets the runway noise proxy reference level to 85 dB'
);

select results_eq(
  $$ select (params #>> '{industry,suspect_weight_factor}')::numeric
     from public.scoring_versions where kind = 'online' and label = 'v6' $$,
  $$ values (0.5::numeric) $$,
  'v6 sets the suspect industrial site weight factor to 0.5'
);

insert into private.industrial_sites (
  source_facility_id, reporting_year, name, location, reported_location,
  sector_code, main_activity_code, impact_codes, air_releases, is_top_emitter, source_version
)
select
  seed.id, 2024, seed.name,
  extensions.st_point(seed.lng, seed.lat, 4326)::extensions.geography,
  extensions.st_point(seed.lng, seed.lat, 4326)::extensions.geography,
  'metals', '2(a)', array['air']::text[], '{"nox": 100}'::jsonb, false, 'v6_test'
from (
  values
    ('V6-OK', 'Normal Plant', 21.2400, 45.7600),
    ('V6-SUS1', 'Suspect A', 21.2350, 45.7550),
    ('V6-SUS2', 'Suspect B', 21.2350, 45.7550),
    ('V6-CORR', 'Corrected Plant', 21.2250, 45.7500)
) as seed (id, name, lng, lat);

insert into private.industrial_site_overrides (source_facility_id, location, note)
values (
  'V6-CORR',
  extensions.st_point(21.2300, 45.7520, 4326)::extensions.geography,
  'Moved to real site'
);

select private.finish_industrial_import(2024::smallint, 'v6_test', 5000, 150);

select results_eq(
  $$
    select name, coordinate_status
    from private.industrial_sites_near(
      extensions.st_point(21.2300, 45.7520, 4326)::extensions.geography,
      2024::smallint,
      'v6_test',
      5000
    )
    order by name
  $$,
  $$ values
    ('Corrected Plant'::text, 'corrected'::text),
    ('Normal Plant'::text, 'ok'::text),
    ('Suspect A'::text, 'suspect'::text),
    ('Suspect B'::text, 'suspect'::text)
  $$,
  'industrial_sites_near returns coordinate_status for ok, suspect and corrected sites'
);

select * from finish();
rollback;
