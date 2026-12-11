set local statement_timeout = '30min';

select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('propertyscore.snapshot') & 2147483647, 3);

create table private.cell_building_areas (
  snapshot_id uuid not null references public.score_snapshots (id) on delete cascade,
  cell_id uuid not null references private.grid_cells (id) on delete cascade,
  building_area_m2 double precision not null check (building_area_m2 >= 0),
  created_at timestamptz not null default now(),
  primary key (snapshot_id, cell_id)
);

comment on table private.cell_building_areas is 'Footprint area of the OSM buildings whose centre falls in each cell of a snapshot, measured from noise_buildings; the weight of a cell in the city averages and percentiles. A city without buildings in the snapshot has no rows and is weighted by cells.';

create index cell_building_areas_cell_id_idx on private.cell_building_areas (cell_id);

alter table private.cell_building_areas enable row level security;
revoke all on private.cell_building_areas from public, anon, authenticated, service_role;

grant select, insert, delete on private.cell_building_areas to smart_check_snapshot_worker;
create policy "Snapshot worker reads building areas of its build" on private.cell_building_areas
  for select to smart_check_snapshot_worker
  using (exists (select from public.score_snapshots s where s.id = snapshot_id and s.status = 'building'));
create policy "Snapshot worker measures building areas of its build" on private.cell_building_areas
  for insert to smart_check_snapshot_worker
  with check (exists (select from public.score_snapshots s where s.id = snapshot_id and s.status = 'building'));
create policy "Snapshot worker replaces building areas of its build" on private.cell_building_areas
  for delete to smart_check_snapshot_worker
  using (exists (select from public.score_snapshots s where s.id = snapshot_id and s.status = 'building'));

grant select on private.cell_building_areas to smart_check_report_worker;
create policy "Report worker reads published building areas" on private.cell_building_areas
  for select to smart_check_report_worker
  using (exists (select from public.score_snapshots s where s.id = snapshot_id and s.status in ('ready', 'superseded')));

create function private.measure_cell_building_areas(p_snapshot_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from private.cell_building_areas where snapshot_id = p_snapshot_id;

  with measured_cities as (
    select distinct b.city_id
    from private.noise_buildings b
    where b.snapshot_id = p_snapshot_id
  ),
  building_cells as (
    select g.id as cell_id, sum(extensions.st_area(b.geometry)) as area_m2
    from private.noise_buildings b
    join private.grid_cells g
      on g.city_id = b.city_id
      and extensions.st_covers(g.geometry, extensions.st_centroid(b.geometry))
    join private.cell_scores cs on cs.snapshot_id = p_snapshot_id and cs.cell_id = g.id
    where b.snapshot_id = p_snapshot_id
    group by g.id
  )
  insert into private.cell_building_areas (snapshot_id, cell_id, building_area_m2)
  select p_snapshot_id, cs.cell_id, coalesce(bc.area_m2, 0)
  from private.cell_scores cs
  join private.grid_cells g on g.id = cs.cell_id
  join measured_cities m on m.city_id = g.city_id
  left join building_cells bc on bc.cell_id = cs.cell_id
  where cs.snapshot_id = p_snapshot_id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function private.weighted_average(p_values numeric[], p_weights double precision[])
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(sum(t.weight) filter (where t.value is not null), 0) > 0 then
      sum(t.value * t.weight::numeric) filter (where t.value is not null)
        / sum(t.weight::numeric) filter (where t.value is not null)
    else avg(t.value)
  end
  from unnest(p_values, p_weights) as t (value, weight);
$$;

create function private.weighted_percent_below(
  p_values numeric[],
  p_weights double precision[],
  p_target numeric
)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_target is null then null
    when coalesce(sum(t.weight) filter (where t.value is not null), 0) > 0 then
      100.0 * (
        coalesce(sum(t.weight::numeric) filter (where t.value < p_target), 0)
        + 0.5 * coalesce(sum(t.weight::numeric) filter (where t.value = p_target), 0)
      ) / sum(t.weight::numeric) filter (where t.value is not null)
    else
      100.0 * (
        count(*) filter (where t.value < p_target)
        + 0.5 * count(*) filter (where t.value = p_target)
      ) / nullif(count(t.value), 0)
  end
  from unnest(p_values, p_weights) as t (value, weight);
$$;

create function private.score_distribution(p_values numeric[], p_areas double precision[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with points as (
    select least(floor(t.value / 5), 19)::integer as bin, t.area::numeric as area
    from unnest(p_values, p_areas) as t (value, area)
    where t.value is not null
  ),
  total as (
    select coalesce(sum(points.area), 0) as area from points
  )
  select case
    when total.area > 0 then jsonb_build_object(
      'histogram', (
        select jsonb_agg(round(100 * coalesce(bucket.area, 0) / total.area, 1) order by bins.bin)
        from generate_series(0, 19) as bins (bin)
        left join (
          select points.bin, sum(points.area) as area
          from points
          where points.area is not null
          group by points.bin
        ) as bucket on bucket.bin = bins.bin
      ),
      'histogram_unit', 'built_area_pct'
    )
    else jsonb_build_object(
      'histogram', private.score_histogram(p_values),
      'histogram_unit', 'cells'
    )
  end
  from total;
$$;

comment on function private.score_distribution(numeric[], double precision[]) is
  'The 20-bin score histogram of a city: the percent of its built-up area in each 5-point bin when the cells have building areas, otherwise the number of cells, with histogram_unit saying which.';

create or replace function private.compute_snapshot_stats(p_snapshot_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_stats jsonb;
begin
  perform private.measure_cell_building_areas(p_snapshot_id);

  with cells as (
    select
      c.slug,
      cs.cell_id,
      cs.is_residential,
      cs.overall,
      cs.categories,
      coalesce(cba.building_area_m2, 1) as weight,
      cba.building_area_m2 as building_area,
      cba.building_area_m2 is not null as is_measured
    from private.cell_scores cs
    join private.grid_cells g on g.id = cs.cell_id
    join public.cities c on c.id = g.city_id
    left join private.cell_building_areas cba
      on cba.snapshot_id = cs.snapshot_id and cba.cell_id = cs.cell_id
    where cs.snapshot_id = p_snapshot_id
  ),
  category_keys as (
    select unnest(array[
      'safety', 'accessibility', 'fifteen_minute', 'green', 'noise',
      'air', 'industry', 'education', 'health'
    ]) as key
  ),
  per_category as (
    select
      cells.slug,
      category_keys.key,
      jsonb_build_object(
        'scored', count(*) filter (where jsonb_typeof(cells.categories -> category_keys.key) = 'number'),
        'no_data', count(*) filter (where jsonb_typeof(cells.categories -> category_keys.key) is distinct from 'number'),
        'avg', round(private.weighted_average(
          array_agg((cells.categories ->> category_keys.key)::numeric order by cells.cell_id)
            filter (where cells.is_residential is not false
              and jsonb_typeof(cells.categories -> category_keys.key) = 'number'),
          array_agg(cells.weight order by cells.cell_id)
            filter (where cells.is_residential is not false
              and jsonb_typeof(cells.categories -> category_keys.key) = 'number')
        )),
        'avg_cells', round(avg((cells.categories ->> category_keys.key)::numeric)
          filter (where cells.is_residential is not false
            and jsonb_typeof(cells.categories -> category_keys.key) = 'number'))
      ) || private.score_distribution(
        array_agg((cells.categories ->> category_keys.key)::numeric order by cells.cell_id)
          filter (where cells.is_residential is not false
            and jsonb_typeof(cells.categories -> category_keys.key) = 'number'),
        array_agg(cells.building_area order by cells.cell_id)
          filter (where cells.is_residential is not false
            and jsonb_typeof(cells.categories -> category_keys.key) = 'number')
      ) as stats
    from cells
    cross join category_keys
    group by cells.slug, category_keys.key
  ),
  per_city as (
    select
      cells.slug,
      jsonb_build_object(
        'cells', count(*),
        'residential_cells', count(*) filter (where cells.is_residential is not false),
        'avg_weight', case when bool_or(cells.is_measured) then 'building_area' else 'cells' end,
        'overall', jsonb_build_object(
          'scored', count(cells.overall),
          'avg', round(private.weighted_average(
            array_agg(cells.overall::numeric order by cells.cell_id)
              filter (where cells.is_residential is not false and cells.overall is not null),
            array_agg(cells.weight order by cells.cell_id)
              filter (where cells.is_residential is not false and cells.overall is not null)
          )),
          'avg_cells', round(avg(cells.overall) filter (where cells.is_residential is not false))
        ) || private.score_distribution(
          array_agg(cells.overall::numeric order by cells.cell_id)
            filter (where cells.is_residential is not false and cells.overall is not null),
          array_agg(cells.building_area order by cells.cell_id)
            filter (where cells.is_residential is not false and cells.overall is not null)
        )
      ) as stats
    from cells
    group by cells.slug
  )
  select coalesce(
    jsonb_object_agg(
      per_city.slug,
      per_city.stats || jsonb_build_object(
        'categories',
        (select jsonb_object_agg(pc.key, pc.stats) from per_category pc where pc.slug = per_city.slug)
      )
    ),
    '{}'::jsonb
  )
  into v_stats
  from per_city;

  update public.score_snapshots
  set stats = stats || jsonb_build_object('cities', v_stats)
  where id = p_snapshot_id;

  return v_stats;
end;
$$;

create or replace function private.summarize_report_zone(
  p_snapshot_id uuid,
  p_cell_id uuid,
  p_scores jsonb default null
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with cell as (
    select cs.overall, cs.categories, g.city_id, c.slug, c.name
    from private.cell_scores cs
    join private.grid_cells g on g.id = cs.cell_id
    join public.cities c on c.id = g.city_id
    where cs.snapshot_id = p_snapshot_id and cs.cell_id = p_cell_id
  ),
  target as (
    select
      cell.*,
      case when p_scores is null then cell.overall else (p_scores ->> 'overall')::numeric end as score,
      case when p_scores is null then cell.categories else coalesce(p_scores -> 'categories', '{}'::jsonb) end as scores
    from cell
  ),
  context as (
    select s.period, s.source_dates, s.stats -> 'cities' -> target.slug as city_stats, v.label, v.weights
    from public.score_snapshots s
    join public.scoring_versions v on v.id = s.scoring_version_id
    cross join target
    where s.id = p_snapshot_id
  ),
  peers as (
    select cs.cell_id, cs.overall, cs.categories, coalesce(cba.building_area_m2, 1) as weight
    from private.cell_scores cs
    join private.grid_cells g on g.id = cs.cell_id
    join target on target.city_id = g.city_id
    left join private.cell_building_areas cba
      on cba.snapshot_id = cs.snapshot_id and cba.cell_id = cs.cell_id
    where cs.snapshot_id = p_snapshot_id and cs.is_residential is not false
  ),
  category_keys as (
    select key, position
    from unnest(array[
      'safety', 'accessibility', 'fifteen_minute', 'green', 'noise',
      'air', 'industry', 'education', 'health'
    ]) with ordinality as keys (key, position)
  ),
  category_range as (
    select
      category_keys.key,
      min((peers.categories ->> category_keys.key)::numeric)
        filter (where jsonb_typeof(peers.categories -> category_keys.key) = 'number') as city_min,
      max((peers.categories ->> category_keys.key)::numeric)
        filter (where jsonb_typeof(peers.categories -> category_keys.key) = 'number') as city_max
    from category_keys
    left join peers on true
    group by category_keys.key
  ),
  per_category as (
    select
      category_keys.key,
      jsonb_build_object(
        'score', coalesce(target.scores -> category_keys.key, 'null'::jsonb),
        'cell_score', coalesce(target.categories -> category_keys.key, 'null'::jsonb),
        'percentile', case when jsonb_typeof(target.scores -> category_keys.key) = 'number' then (
          select round(private.weighted_percent_below(
            array_agg((peers.categories ->> category_keys.key)::numeric order by peers.cell_id)
              filter (where jsonb_typeof(peers.categories -> category_keys.key) = 'number'),
            array_agg(peers.weight order by peers.cell_id)
              filter (where jsonb_typeof(peers.categories -> category_keys.key) = 'number'),
            (target.scores ->> category_keys.key)::numeric
          ))
          from peers
        ) end,
        'city_avg', context.city_stats -> 'categories' -> category_keys.key -> 'avg',
        'city_min', category_range.city_min,
        'city_max', category_range.city_max,
        'histogram', coalesce(context.city_stats -> 'categories' -> category_keys.key -> 'histogram', '[]'::jsonb),
        'histogram_unit', coalesce(context.city_stats -> 'categories' -> category_keys.key -> 'histogram_unit', '"cells"'::jsonb),
        'weight', coalesce(context.weights -> category_keys.key, '0'::jsonb)
      ) as summary
    from category_keys
    join category_range on category_range.key = category_keys.key
    cross join target
    cross join context
  )
  select jsonb_build_object(
    'schema_version', 1,
    'city', jsonb_build_object('slug', target.slug, 'name', target.name),
    'snapshot', jsonb_build_object('period', to_char(context.period, 'YYYY-MM-DD'), 'source_dates', context.source_dates),
    'formula', jsonb_build_object('label', context.label, 'weights', context.weights),
    'zone', jsonb_build_object(
      'score', target.score,
      'cell_score', target.overall,
      'precision', case when p_scores is null then 'cell' else 'address' end,
      'percentile', case when target.score is not null then (
        select round(private.weighted_percent_below(
          array_agg(peers.overall::numeric order by peers.cell_id) filter (where peers.overall is not null),
          array_agg(peers.weight order by peers.cell_id) filter (where peers.overall is not null),
          target.score
        ))
        from peers
      ) end,
      'city_avg', context.city_stats -> 'overall' -> 'avg',
      'city_min', (select min(peers.overall) from peers),
      'city_max', (select max(peers.overall) from peers),
      'histogram', coalesce(context.city_stats -> 'overall' -> 'histogram', '[]'::jsonb),
      'histogram_unit', coalesce(context.city_stats -> 'overall' -> 'histogram_unit', '"cells"'::jsonb)
    ),
    'categories', (select jsonb_object_agg(per_category.key, per_category.summary) from per_category)
  )
  from target
  cross join context;
$$;

revoke all on function private.measure_cell_building_areas(uuid) from public, anon, authenticated, service_role;
grant execute on function private.measure_cell_building_areas(uuid) to smart_check_snapshot_worker;

do $$
declare
  v_snapshot_id uuid;
begin
  for v_snapshot_id in select id from public.score_snapshots where status = 'ready' loop
    perform private.compute_snapshot_stats(v_snapshot_id);
  end loop;
end
$$;
