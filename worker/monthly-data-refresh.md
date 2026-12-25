# Monthly data refresh

The order below is the order to run. Each step ends with the check that lets the next one start. Every write here reaches production, so each one needs the user's approval; the check at the end only reads.

The `snapshot` service starts by itself at 02:00 UTC on the 2nd of each month, so steps 1 to 3 must be finished before then.

| Step | What                              | How often                                                                                      |
| ---- | --------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1    | OpenStreetMap extract             | every month                                                                                    |
| 2    | Valhalla tiles                    | every month, with the extract of step 1                                                        |
| 3    | CAS lists and emergency hospitals | when the county health insurance houses publish new lists, checked at least every three months |
| 4    | Snapshot                          | every month                                                                                    |
| 5    | Market statistics                 | every month, once per source                                                                   |
| 6    | Data-state check                  | after step 5, and any time                                                                     |

The services, variables and commands are described in `.claude/rules/worker.md`.

## 1. OpenStreetMap extract

1. On a personal computer (Geofabrik refuses cloud hosts), download `https://download.geofabrik.de/europe/romania-latest.osm.pbf` and the `.md5` file beside it.
2. Upload it over `osm/romania-latest.osm.pbf` in the private bucket `source-extracts`, with content type `application/octet-stream`.

**Check:** the MD5 of the file matches the published one, `osmium fileinfo romania-latest.osm.pbf` shows a replication timestamp from the last few days, and the object in the bucket has the size of the local file and today's date.

## 2. Valhalla tiles

1. Upload the same file with `railway volume files --volume valhalla-tiles upload <file> /romania-latest.osm.pbf --overwrite`.
2. Set `force_rebuild=True` on the `valhalla` service. The change redeploys it and rebuilds the tiles in a few minutes. Walking times are unavailable during the rebuild, so choose a moment with no report in the queue.
3. When the build is done, set `force_rebuild` back to `False`. This redeploys the service once more.

**Check:** the log ends with the server listening on port 8002 and no build error, and `tileset_last_modified` in the answer of `/status` is today's date.

## 3. CAS lists and emergency hospitals

1. Put the new files in `SOURCES_DIR/health/cnas/<city slug>/` with their `surse.csv`, and update `upu-cpu.csv` if a unit opened, closed or changed level.
2. Run `import-health-sources` against the local database first, then against production, adding `--city <slug>` when only some cities have new files.

**Check:** the log has no skipped or unreadable file, and the number of rows stored for each city and kind is close to that of the previous list.

## 4. Snapshot

The scheduled run needs no action. It takes about four hours. Until it ends, merge nothing under `worker/**` or `supabase/migrations/**` and do not change `pnpm-lock.yaml`: a redeploy stops it.

**Check:** the last log line is `build-snapshot done`, and `score_snapshots` has one `ready` row for the current month.

**After a failure:**

1. Read `error_code` on the failed row and the end of the log, and fix the cause.
2. Start the full build again with `railway cron run`. It starts from the beginning. The previous snapshot keeps serving reports until the new one is published.

A run that was killed without a chance to report (`SIGKILL`, out of memory) leaves its row in `building`. The next start sees that its database connection is gone, marks it `failed` with `abandoned` and goes on. If the start is refused with `snapshot_already_building`, the previous process is still alive or its connection has not closed yet: check that no run is active, wait a few minutes and start again.

`--resume` applies only to runs started with `--checkpointed`, which need infrastructure that is not deployed on Railway. It is not the recovery step for the scheduled run.

## 5. Market statistics

Before every reading, open the [Indicele Imospot page](https://www.imospot.ro/indicele-imospot) and check that it still publishes the figures under CC BY 4.0. That public licence is the only basis for reading them. If it is missing or changed, read only apartamente.org (`--source apartamente_org --source apartamente_org_index`) and tell the user.

Run `import-market-statistics` once in the calendar month. The written agreement of apartamente.org allows one reading a month, and the Imospot index is read at the same pace, so do not use `--retry` without the user's decision.

**Check:** `private.market_statistics_runs` has one row per source for the current month with `outcome = 'imported'`. `unchanged` means the publisher has no new edition yet.

## 6. Data-state check

Run this query in the SQL editor of the Supabase project. It writes nothing. Every row should have `is_ok = true`, with the exceptions listed after the query; `value` shows the date found.

| Check                                         | True when                                                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `snapshot_ready`                              | the published snapshot is for the current month and uses the active formula                               |
| `snapshot_not_stuck`                          | no run waits for a checkpoint resume, and no run is `building` without a live worker                      |
| `osm_extract_uploaded`                        | the extract in the bucket was uploaded no earlier than seven days before the month started                |
| `snapshot_osm_date`, `snapshot_valhalla_date` | the published snapshot used an extract and tiles no older than ten days before the month started          |
| `market_statistics_<source>`                  | the source was imported this month                                                                        |
| `cas_lists_<city>`                            | the newest list of every kind was imported in the last three months; `value` is the oldest of their dates |
| `emergency_hospitals_<city>`                  | the open units of the city were imported again in the last three months                                   |

```sql
with month as (
  select date_trunc('month', now() at time zone 'utc')::date as first_day
),
active as (
  select s.period, s.source_dates, v.is_active as uses_active_formula
  from public.score_snapshots s
  join public.scoring_versions v on v.id = s.scoring_version_id
  where s.status = 'ready'
),
extract as (
  select max(updated_at)::date as uploaded_on
  from storage.objects
  where bucket_id = 'source-extracts' and name = 'osm/romania-latest.osm.pbf'
),
stuck as (
  select string_agg(id::text, ', ') as ids
  from public.score_snapshots
  where routing_pending
    or (status = 'building' and not exists (select 1 from private.score_snapshot_lock_holders()))
),
current_cas_lists as (
  select distinct on (city_id, kind) city_id, kind, list_date, created_at
  from private.cnas_providers
  where list_date <= current_date
  order by city_id, kind, list_date desc, created_at
),
checks as (
  select 1 as position, 'snapshot_ready' as check_name,
    (select period = first_day and uses_active_formula from active) as is_ok,
    (select period::text from active) as value
  from month
  union all
  select 2, 'snapshot_not_stuck', ids is null, ids
  from stuck
  union all
  select 3, 'osm_extract_uploaded', uploaded_on >= first_day - 7, uploaded_on::text
  from month cross join extract
  union all
  select 4, 'snapshot_osm_date',
    (select (source_dates ->> 'osm')::date >= first_day - 10 from active),
    (select source_dates ->> 'osm' from active)
  from month
  union all
  select 5, 'snapshot_valhalla_date',
    (select (source_dates ->> 'walk_routing')::date >= first_day - 10 from active),
    (select source_dates ->> 'walk_routing' from active)
  from month
  union all
  select 6, 'market_statistics_' || s.source,
    exists (
      select 1 from private.market_statistics_runs r
      where r.source = s.source and r.run_month = first_day and r.outcome = 'imported'
    ),
    (
      select max(r.run_month)::text from private.market_statistics_runs r
      where r.source = s.source and r.outcome = 'imported'
    )
  from month
  cross join (
    values ('apartamente_org'), ('apartamente_org_index'), ('imospot_index')
  ) as s(source)
  union all
  select 7, 'cas_lists_' || c.slug,
    min(l.created_at) >= first_day - interval '3 months',
    min(l.list_date)::text
  from month
  cross join public.cities c
  left join current_cas_lists l on l.city_id = c.id
  where c.has_online_coverage
  group by c.slug, first_day
  union all
  select 8, 'emergency_hospitals_' || c.slug,
    max(h.updated_at) >= first_day - interval '3 months',
    max(h.updated_at)::date::text
  from month
  cross join public.cities c
  left join private.emergency_hospitals h on h.city_id = c.id and h.valid_to is null
  where c.has_online_coverage
  group by c.slug, first_day
)
select check_name, coalesce(is_ok, false) as is_ok, value
from checks
order by position, check_name;
```

Two situations are normal:

- From the 1st of the month until the scheduled run ends, `snapshot_ready`, `snapshot_osm_date` and `snapshot_valhalla_date` can be false because the published snapshot is still last month's.
- `market_statistics_<source>` is false when the run ended with `unchanged`: the publisher had no new edition, and `value` shows the last month imported.
