begin;

create extension if not exists pgtap with schema extensions;

select plan(8);

select results_eq(
  $$ select label, (params #>> '{green,small_min_ha}')::numeric
     from public.scoring_versions where kind = 'online' and label in ('v4', 'v5') order by label $$,
  $$ values ('v4'::text, 0.2::numeric), ('v5'::text, 0.2::numeric) $$,
  'The formulas v4 and v5 count parks from 0.2 ha as small parks'
);

select results_eq(
  $$ select is_active, (params #>> '{green,small_min_ha}')::numeric
     from public.scoring_versions where kind = 'online' and label = 'v3' $$,
  $$ values (false, 0.5::numeric) $$,
  'The v3 formula stays inactive with its 0.5 ha threshold, so its snapshots and reports keep it'
);

select results_eq(
  $$ select
       v4.weights = v3.weights,
       (v4.params - 'green') = (v3.params - 'green'),
       (v4.params -> 'green') - 'small_min_ha' = (v3.params -> 'green') - 'small_min_ha'
     from public.scoring_versions v4
     join public.scoring_versions v3 on v3.kind = v4.kind and v3.label = 'v3'
     where v4.kind = 'online' and v4.label = 'v4' $$,
  $$ values (true, true, true) $$,
  'v4 changes only the small park threshold and keeps every other weight and parameter of v3'
);

update public.score_snapshots set status = 'failed', finished_at = now(), error_code = 'test_setup'
where status = 'building';

select id as sibiu_id from public.cities where slug = 'sibiu' \gset
select private.build_grid_cells(:'sibiu_id', 175);
select private.start_score_snapshot('2026-12-01') as snapshot_id \gset
select private.seed_cell_scores(:'snapshot_id', :'sibiu_id');

select results_eq(
  format($$ select v.label from public.score_snapshots s join public.scoring_versions v on v.id = s.scoring_version_id where s.id = %L $$, :'snapshot_id'),
  $$ values ('v5'::text) $$,
  'A new snapshot is scored with the active v5, which keeps the v4 green parameters'
);

select (params #>> '{green,small_min_ha}')::numeric as v4_small_ha
from public.scoring_versions where kind = 'online' and label = 'v4' \gset
select (params #>> '{green,small_min_ha}')::numeric as v3_small_ha
from public.scoring_versions where kind = 'online' and label = 'v3' \gset

-- A pocket park of about 0.22 ha next to Str. Diaconul Coressi and a 6 ha park about 1 km away.
insert into private.green_area_sources (snapshot_id, city_id, source, source_ref, name, kind, is_public, geometry)
select :'snapshot_id', :'sibiu_id', 'osm', seed.ref, seed.name, 'park'::private.green_area_kind, true,
  extensions.st_multi(extensions.st_makeenvelope(seed.w, seed.s, seed.e, seed.n, 4326))::extensions.geography
from (
  values
    ('osm:way/11', 'Parcul Gheorghe Țițeica', 24.16500, 45.79120, 24.16560, 45.79162),
    ('osm:way/12', 'Parcul Mare', 24.15000, 45.79500, 24.15315, 45.79720)
) as seed (ref, name, w, s, e, n);

select private.merge_green_areas(:'snapshot_id', :'sibiu_id', 0.05);

select id as pocket_id from private.green_areas where snapshot_id = :'snapshot_id' and name = 'Parcul Gheorghe Țițeica' \gset
select id as big_id from private.green_areas where snapshot_id = :'snapshot_id' and name = 'Parcul Mare' \gset
select private.find_grid_cell(extensions.st_point(24.1653, 45.7909, 4326)::extensions.geography, 175) as home_cell \gset

select results_eq(
  format($$ select area_ha between 0.2 and 0.5 from private.green_areas where id = %L $$, :'pocket_id'),
  $$ values (true) $$,
  'The pocket park is between the v4 and the v3 thresholds'
);

select results_eq(
  format(
    $$ select
         (select nearest_small_id from private.measure_green_cells(%1$L, %2$L, array[300, 500, 1000], %3$s, 5) where cell_id = %5$L),
         (select nearest_small_id from private.measure_green_cells(%1$L, %2$L, array[300, 500, 1000], %4$s, 5) where cell_id = %5$L) $$,
    :'snapshot_id', :'sibiu_id', :'v4_small_ha', :'v3_small_ha', :'home_cell'
  ),
  format($$ values (%L::uuid, %L::uuid) $$, :'pocket_id', :'big_id'),
  'With v4 the nearest small park of the cell is the pocket park; with v3 it was the park 1 km away'
);

select results_eq(
  format(
    $$ select point.nearest_small_id, point.nearest_small_m < 250
       from private.measure_green_point(
         %L, %L, extensions.st_point(24.1653, 45.7909, 4326)::extensions.geography,
         array[300, 500, 1000], %s, 5
       ) as point $$,
    :'snapshot_id', :'sibiu_id', :'v4_small_ha'
  ),
  format($$ values (%L::uuid, true) $$, :'pocket_id'),
  'At the address, v4 measures the pocket park as the nearest small park'
);

select results_eq(
  format(
    $$ select c ->> 'poi_id'
       from private.green_park_walk_candidates(
         %L, %L,
         jsonb_build_array(
           jsonb_build_object('key', 'small', 'min_ha', %s, 'search_radius_m', 1200, 'max_candidates', 5),
           jsonb_build_object('key', 'large', 'min_ha', 5, 'search_radius_m', 3000, 'max_candidates', 5)
         )
       ) as w
       cross join lateral jsonb_array_elements(w.candidates) as c
       where w.cell_id = %L and c ->> 'key' = 'small'
       order by (c ->> 'straight_m')::numeric $$,
    :'snapshot_id', :'sibiu_id', :'v4_small_ha', :'home_cell'
  ),
  format($$ values (%L::text), (%L::text) $$, :'pocket_id', :'big_id'),
  'The walk router gets the pocket park as a small park, so its distance is a walk like for the other parks'
);

select * from finish();
rollback;
