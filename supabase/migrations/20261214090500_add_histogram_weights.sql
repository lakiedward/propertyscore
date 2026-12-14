create or replace function private.score_distribution(p_values numeric[], p_areas double precision[])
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
    select coalesce(sum(points.area), 0) as area,
      power(10::numeric, coalesce(max(scale(points.area)), 0)) as multiplier
    from points
  ),
  buckets as (
    select bins.bin, coalesce(sum(points.area), 0) as area
    from generate_series(0, 19) as bins (bin)
    left join points on points.bin = bins.bin
    group by bins.bin
  )
  select case
    when total.area > 0 then jsonb_build_object(
      'histogram', (
        select jsonb_agg(round(100 * buckets.area / total.area, 1) order by buckets.bin)
        from buckets
      ),
      'histogram_weights', (
        select jsonb_agg(trunc(buckets.area * total.multiplier)::text order by buckets.bin)
        from buckets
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
    select cs.cell_id, cs.overall, cs.categories, cba.building_area_m2 as area, coalesce(cba.building_area_m2, 1) as weight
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
      ) || case when context.city_stats -> 'categories' -> category_keys.key ->> 'histogram_unit' = 'built_area_pct' then
        jsonb_strip_nulls(jsonb_build_object('histogram_weights', coalesce(
          context.city_stats -> 'categories' -> category_keys.key -> 'histogram_weights',
          (
            select private.score_distribution(
              array_agg((peers.categories ->> category_keys.key)::numeric order by peers.cell_id),
              array_agg(peers.area order by peers.cell_id)
            ) -> 'histogram_weights'
            from peers
            where jsonb_typeof(peers.categories -> category_keys.key) = 'number'
          )
        )))
      else '{}'::jsonb end as summary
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
    ) || case when context.city_stats -> 'overall' ->> 'histogram_unit' = 'built_area_pct' then
      jsonb_strip_nulls(jsonb_build_object('histogram_weights', coalesce(
        context.city_stats -> 'overall' -> 'histogram_weights',
        (
          select private.score_distribution(
            array_agg(peers.overall::numeric order by peers.cell_id),
            array_agg(peers.area order by peers.cell_id)
          ) -> 'histogram_weights'
          from peers
          where peers.overall is not null
        )
      )))
    else '{}'::jsonb end,
    'categories', (select jsonb_object_agg(per_category.key, per_category.summary) from per_category)
  )
  from target
  cross join context;
$$;
