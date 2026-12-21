begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

select results_eq(
  $$ select label from public.scoring_versions where kind = 'online' and is_active $$,
  $$ values ('v6'::text) $$,
  'The active online formula is v6'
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
       (v5.params - 'accessibility' - 'green' - 'calibration') = (v4.params - 'accessibility' - 'green'),
       (v5.params -> 'accessibility') - 'walk_link' - 'origin_fallback' = (v4.params -> 'accessibility'),
       (v5.params -> 'green') - 'walk_candidates' = (v4.params -> 'green')
     from public.scoring_versions v5
     join public.scoring_versions v4 on v4.kind = v5.kind and v4.label = 'v4'
     where v5.kind = 'online' and v5.label = 'v5' $$,
  $$ values (true, true, true, true) $$,
  'v5 only adds the walking-link, park-candidate and calibration rules and keeps every other weight and parameter of v4'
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

select results_eq(
  $$ select v4.params -> 'green' ? 'walk_candidates', v5.params #> '{green,walk_candidates}'
     from public.scoring_versions v5
     join public.scoring_versions v4 on v4.kind = v5.kind and v4.label = 'v4'
     where v5.kind = 'online' and v5.label = 'v5' $$,
  $$ values (false, '{"first": 5, "margin_m": 100, "max": 25}'::jsonb) $$,
  'v5 routes parks until none can beat the shortest walk (5 first, 100 m margin, 25 at most); v4 keeps 5'
);

select results_eq(
  $$ select v4.params ? 'calibration', v5.params -> 'calibration'
     from public.scoring_versions v5
     join public.scoring_versions v4 on v4.kind = v5.kind and v4.label = 'v4'
     where v5.kind = 'online' and v5.label = 'v5' $$,
  $$ values (false, '{"safety": {"neutral": 50, "full_at": 63}, "accessibility": {"full_at": 63}, "fifteen_minute": {"full_at": 87}, "green": {"full_at": 77}, "noise": {"full_at": 83}, "air": {"full_at": 78}, "health": {"full_at": 93}}'::jsonb) $$,
  'v5 puts the scores on the national scale with fixed anchors (variant V3); v4 keeps the old scale'
);

select * from finish();
rollback;
