begin;

create extension if not exists pgtap with schema extensions;

select plan(4);

select results_eq(
  $$ select label from public.scoring_versions where kind = 'online' and is_active $$,
  $$ values ('v5'::text) $$,
  'The active online formula is v5'
);

select results_eq(
  $$ select is_active, params -> 'accessibility' ? 'walk_link', params -> 'accessibility' ? 'origin_fallback'
     from public.scoring_versions where kind = 'online' and label = 'v4' $$,
  $$ values (false, false, false) $$,
  'v4 stays inactive without the new walking-link keys, so its snapshots route as before'
);

select results_eq(
  $$ select
       v5.weights = v4.weights,
       (v5.params - 'accessibility') = (v4.params - 'accessibility'),
       (v5.params -> 'accessibility') - 'walk_link' - 'origin_fallback' = (v4.params -> 'accessibility')
     from public.scoring_versions v5
     join public.scoring_versions v4 on v4.kind = v5.kind and v4.label = 'v4'
     where v5.kind = 'online' and v5.label = 'v5' $$,
  $$ values (true, true, true) $$,
  'v5 only adds the walking-link rules and keeps every other weight and parameter of v4'
);

select results_eq(
  $$ select
       params #> '{accessibility,walk_link}',
       params #> '{accessibility,origin_fallback}'
     from public.scoring_versions where kind = 'online' and label = 'v5' $$,
  $$ values (
       '{"snap_max_m": 150, "private_max_m": 150, "private_max_m_residential": 250}'::jsonb,
       '{"stop_within_m": 200, "streets": 3, "max_m": 150, "detour_factor": 1.3}'::jsonb
     ) $$,
  'v5 links residential cells through 250 m of private alleys and gives zero-access cells three fallback streets'
);

select * from finish();
rollback;
