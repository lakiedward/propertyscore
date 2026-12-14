begin;

create extension if not exists pgtap with schema extensions;

select plan(28);

update public.score_snapshots set status = 'failed', finished_at = now(), error_code = 'test_setup'
where status = 'building';

select id as sibiu_id from public.cities where slug = 'sibiu' \gset

select private.build_grid_cells(:'sibiu_id', 175);

select private.find_grid_cell(extensions.st_point(24.15192, 45.79705, 4326)::extensions.geography, 175) as cell_a \gset

select neighbour_id as cell_b
from private.grid_cell_neighbours(:'sibiu_id', 175)
where cell_id = :'cell_a'
order by neighbour_id
limit 1 \gset

select neighbour_id as cell_c
from private.grid_cell_neighbours(:'sibiu_id', 175)
where cell_id = :'cell_a' and neighbour_id <> :'cell_b'
order by neighbour_id
limit 1 \gset

select private.start_score_snapshot('2026-11-01') as snapshot_id \gset
select private.seed_cell_scores(:'snapshot_id', :'sibiu_id');

update private.cell_scores
set
  is_residential = cell_id in (:'cell_a', :'cell_b', :'cell_c'),
  overall = case cell_id when :'cell_a'::uuid then 20 when :'cell_b'::uuid then 60 end,
  categories = case cell_id
    when :'cell_a'::uuid then '{"accessibility": 20, "green": 50}'::jsonb
    when :'cell_b'::uuid then '{"accessibility": 60, "green": 50}'::jsonb
    when :'cell_c'::uuid then '{"accessibility": 100, "green": 80}'::jsonb
    else '{}'::jsonb
  end
where snapshot_id = :'snapshot_id';

insert into private.noise_buildings (snapshot_id, city_id, geometry)
select
  :'snapshot_id',
  :'sibiu_id',
  extensions.st_multi(extensions.st_transform(
    extensions.st_expand(extensions.st_transform(g.center::extensions.geometry, 3844), b.half_side_m),
    4326
  ))::extensions.geography
from (values (:'cell_a'::uuid, 10), (:'cell_b'::uuid, 20)) as b (cell_id, half_side_m)
join private.grid_cells g on g.id = b.cell_id;

select private.compute_snapshot_stats(:'snapshot_id');

select results_eq(
  format($$
    select round(building_area_m2 / 100)::integer
    from private.cell_building_areas
    where snapshot_id = %L and cell_id in (%L, %L, %L)
    order by building_area_m2
  $$, :'snapshot_id', :'cell_a', :'cell_b', :'cell_c'),
  $$ values (0), (4), (16) $$,
  'Each cell gets the footprint of the buildings whose centre falls in it, and zero without any'
);

select is(
  (select count(*)::integer from private.cell_building_areas where snapshot_id = :'snapshot_id'),
  (select count(*)::integer from private.cell_scores where snapshot_id = :'snapshot_id'),
  'Every cell of a city with buildings is measured'
);

select results_eq(
  format($$
    select
      (stats #>> '{cities,sibiu,categories,accessibility,avg}')::integer,
      (stats #>> '{cities,sibiu,categories,accessibility,avg_cells}')::integer,
      stats #>> '{cities,sibiu,avg_weight}'
    from public.score_snapshots where id = %L
  $$, :'snapshot_id'),
  $$ values (52, 60, 'building_area') $$,
  'The city average weighs each residential cell by its building footprint'
);

select results_eq(
  format($$
    select
      (stats #>> '{cities,sibiu,categories,accessibility,histogram,4}')::numeric,
      (stats #>> '{cities,sibiu,categories,accessibility,histogram,12}')::numeric,
      (stats #>> '{cities,sibiu,categories,accessibility,histogram,19}')::numeric,
      stats #>> '{cities,sibiu,categories,accessibility,histogram_unit}'
    from public.score_snapshots where id = %L
  $$, :'snapshot_id'),
  $$ values (20.0, 80.0, 0.0, 'built_area_pct') $$,
  'The histogram gives the percent of the built-up area in each bin'
);

select results_eq(
  format($$
    select
      summary #>> '{categories,accessibility,histogram_unit}',
      (summary #>> '{categories,accessibility,histogram,12}')::numeric
    from private.summarize_report_zone(%L, %L) as summary
  $$, :'snapshot_id', :'cell_b'),
  $$ values ('built_area_pct', 80.0) $$,
  'A report freezes the weighted histogram with its unit'
);

select results_eq(
  format($$ select (stats #>> '{cities,sibiu,categories,green,avg}')::integer from public.score_snapshots where id = %L $$, :'snapshot_id'),
  $$ values (50) $$,
  'A cell without buildings does not pull the average'
);

select results_eq(
  format($$
    select
      (summary #>> '{categories,accessibility,percentile}')::integer,
      (summary #>> '{categories,accessibility,city_avg}')::integer,
      (summary #>> '{categories,accessibility,city_min}')::integer,
      (summary #>> '{categories,accessibility,city_max}')::integer
    from private.summarize_report_zone(%L, %L) as summary
  $$, :'snapshot_id', :'cell_b'),
  $$ values (60, 52, 20, 100) $$,
  'Better than X% counts the built-up area below the score, and the range stays over the cells'
);

select results_eq(
  format($$
    select (summary #>> '{categories,accessibility,percentile}')::integer
    from private.summarize_report_zone(%L, %L, '{"overall": null, "categories": {"accessibility": 61}}') as summary
  $$, :'snapshot_id', :'cell_b'),
  $$ values (100) $$,
  'An address score above every built-up cell beats all of the built-up area'
);

select is(
  (select summary #> '{categories,accessibility,histogram_weights}'
   from private.summarize_report_zone(:'snapshot_id', :'cell_b') as summary),
  (select stats #> '{cities,sibiu,categories,accessibility,histogram_weights}'
   from public.score_snapshots where id = :'snapshot_id'),
  'Reports use the category weights from the snapshot'
);

select is(
  (select jsonb_array_length(summary #> '{zone,histogram_weights}')
   from private.summarize_report_zone(:'snapshot_id', :'cell_b') as summary),
  20,
  'The overall score freezes all twenty weights'
);

update public.score_snapshots
set stats = stats #- '{cities,sibiu,overall,histogram_weights}' #- '{cities,sibiu,categories,accessibility,histogram_weights}'
where id = :'snapshot_id';

select is(
  (select jsonb_array_length(summary #> '{categories,accessibility,histogram_weights}')
   from private.summarize_report_zone(:'snapshot_id', :'cell_b') as summary),
  20,
  'New reports on older snapshots recover missing weights from measured areas'
);

select is(
  (select summary #> '{zone,histogram_weights}'
   from private.summarize_report_zone(:'snapshot_id', :'cell_b') as summary),
  (select summary #> '{categories,accessibility,histogram_weights}'
   from private.summarize_report_zone(:'snapshot_id', :'cell_b') as summary),
  'With identical measured areas the recovered overall and category weights agree'
);

delete from private.noise_buildings where snapshot_id = :'snapshot_id';
select private.compute_snapshot_stats(:'snapshot_id');

select is(
  (select count(*)::integer from private.cell_building_areas where snapshot_id = :'snapshot_id'),
  0,
  'A city without buildings in the snapshot is not measured'
);

select results_eq(
  format($$
    select
      (stats #>> '{cities,sibiu,categories,accessibility,avg}')::integer,
      stats #>> '{cities,sibiu,avg_weight}'
    from public.score_snapshots where id = %L
  $$, :'snapshot_id'),
  $$ values (60, 'cells') $$,
  'Without buildings the city average falls back to the cells'
);

select results_eq(
  format($$
    select
      (stats #>> '{cities,sibiu,categories,accessibility,histogram,4}')::integer,
      (stats #>> '{cities,sibiu,categories,accessibility,histogram,12}')::integer,
      (stats #>> '{cities,sibiu,categories,accessibility,histogram,19}')::integer,
      stats #>> '{cities,sibiu,categories,accessibility,histogram_unit}'
    from public.score_snapshots where id = %L
  $$, :'snapshot_id'),
  $$ values (1, 1, 1, 'cells') $$,
  'Without buildings the histogram counts the cells'
);

select results_eq(
  format($$
    select (summary #>> '{categories,accessibility,percentile}')::integer
    from private.summarize_report_zone(%L, %L) as summary
  $$, :'snapshot_id', :'cell_b'),
  $$ values (50) $$,
  'Without buildings Better than X% falls back to the cells'
);

select is(
  private.weighted_average(array[10, 30]::numeric[], array[1, 3]::double precision[]),
  25::numeric,
  'The weighted average weighs each value'
);

select is(
  private.weighted_average(array[10, 30]::numeric[], array[0, 0]::double precision[]),
  20::numeric,
  'Weights that add up to zero fall back to the plain average'
);

select is(
  private.score_distribution(array[10, 20, 30]::numeric[], array[1, 2, 1]::double precision[]) -> 'histogram' -> 4,
  '50.0'::jsonb,
  'A bin holds its share of the total area'
);

select is(
  private.weighted_percent_below(array[10, 20, 30]::numeric[], array[1, 2, 1]::double precision[], 20),
  50::numeric,
  'A tie counts half of its weight'
);

select is(
  private.score_distribution(array[0, 100, null]::numeric[], array[99.004, 0.996, 400]::double precision[]) -> 'histogram_weights',
  '["99004","0","0","0","0","0","0","0","0","0","0","0","0","0","0","0","0","0","0","996"]'::jsonb,
  'An unscored cell is excluded and a share below one percent keeps its precision'
);

select is(
  private.score_distribution(array[0, 100]::numeric[], array[99.004, 0.996]::double precision[]) #> '{histogram,19}',
  '1.0'::jsonb,
  'Legacy percentages remain rounded'
);

select is(
  private.score_distribution(array[0, 95, 100]::numeric[], array[99, 0.125, 0.875]::double precision[]) #> '{histogram_weights,19}',
  '"1000"'::jsonb,
  'The last bin includes 100 and keeps exactly one percent'
);

select ok(
  not (private.score_distribution(array[0, 95]::numeric[], array[0, 0]::double precision[]) ? 'histogram_weights'),
  'Cell counts have no area weights'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';

select throws_ok(
  $$ select count(*) from private.cell_building_areas $$,
  '42501',
  null,
  'A visitor cannot read the building areas'
);

set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "11111111-1111-1111-1111-111111111111"}';

select throws_ok(
  $$ select count(*) from private.cell_building_areas $$,
  '42501',
  null,
  'A signed-in user cannot read the building areas'
);

select throws_ok(
  format($$ select private.measure_cell_building_areas(%L) $$, :'snapshot_id'),
  '42501',
  null,
  'A signed-in user cannot measure building areas'
);

reset role;

select is(
  (select count(*)::integer from private.cell_building_areas where snapshot_id = :'snapshot_id'),
  0,
  'Nothing was written by the refused calls'
);

select * from finish();
rollback;
