create table private.listing_photo_moves (
  path text primary key,
  new_path text unique,
  created_at timestamptz not null default now()
);

comment on table private.listing_photo_moves is 'Listing photo files whose public link has to stop working. With new_path the worker renames the file, because the owner keeps the photo; without it the worker deletes the file, because no photo uses it any more.';

alter table private.listing_photo_moves enable row level security;
revoke all on table private.listing_photo_moves from public, anon, authenticated;

create function private.new_listing_photo_path(p_path text, p_listing_id uuid)
returns text
language sql
volatile
set search_path = ''
as $$
  select split_part(p_path, '/', 1) || '/' || p_listing_id || '/' || gen_random_uuid()
    || coalesce(substring(p_path from '\.[^./]+$'), '');
$$;

create function private.hide_photos_of_unpublished_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.listing_photo_moves (path, new_path)
  select photos.path, private.new_listing_photo_path(photos.path, new.id)
  from public.listing_photos as photos
  where photos.listing_id = new.id
  on conflict (path) do update set new_path = excluded.new_path
  where listing_photo_moves.new_path is null;
  return null;
end;
$$;

create trigger listings_hide_photos
  after update of status on public.listings
  for each row
  when (old.status = 'approved' and new.status <> 'approved')
  execute function private.hide_photos_of_unpublished_listing();

create function private.drop_unused_listing_photo_files()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.listing_photo_moves (path)
  select distinct removed.path
  from removed
  where not exists (select 1 from public.listing_photos where listing_photos.path = removed.path)
  on conflict (path) do nothing;
  return null;
end;
$$;

create trigger listing_photos_drop_unused_files
  after delete on public.listing_photos
  referencing old table as removed
  for each statement execute function private.drop_unused_listing_photo_files();

create index listing_photos_path_idx on public.listing_photos (path);

create function private.next_listing_photo_move(p_after text)
returns table (path text, new_path text, is_used boolean, is_overdue boolean)
language sql
stable
set search_path = ''
as $$
  select
    moves.path,
    moves.new_path,
    exists (select 1 from public.listing_photos where listing_photos.path = moves.path),
    moves.created_at < now() - interval '1 hour'
  from private.listing_photo_moves as moves
  where p_after is null or moves.path > p_after
  order by moves.path
  limit 1;
$$;

create function private.finish_listing_photo_move(p_path text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  target text;
begin
  select new_path into target from private.listing_photo_moves where path = p_path for update;
  if not found then
    return;
  end if;

  if target is not null then
    perform 1
    from public.listings
    where id in (select listing_id from public.listing_photos where path = p_path)
    order by id
    for update;

    update public.listing_photos set path = target where path = p_path;
    if not found then
      insert into private.listing_photo_moves (path) values (target) on conflict (path) do nothing;
      update private.listing_photo_moves set new_path = null where path = p_path;
      return;
    end if;
  end if;

  delete from private.listing_photo_moves where path = p_path;
end;
$$;

comment on function private.finish_listing_photo_move(text) is 'Called by the worker once the file is renamed or deleted. Points the photo to its new file; when the photo was removed meanwhile, both files are left for deletion.';

revoke all on function private.new_listing_photo_path(text, uuid) from public, anon, authenticated;
revoke all on function private.hide_photos_of_unpublished_listing() from public, anon, authenticated;
revoke all on function private.drop_unused_listing_photo_files() from public, anon, authenticated;
revoke all on function private.next_listing_photo_move(text) from public, anon, authenticated;
revoke all on function private.finish_listing_photo_move(text) from public, anon, authenticated;

create function public.admin_overdue_listing_photos()
returns table (photo_count integer, oldest_at timestamptz, listing_ids uuid[])
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
  return query
  select
    count(*)::integer,
    min(moves.created_at),
    coalesce(array_agg(distinct split_part(moves.path, '/', 2)::uuid), '{}')
  from private.listing_photo_moves as moves
  where moves.created_at < now() - interval '1 hour';
end;
$$;

comment on function public.admin_overdue_listing_photos() is 'Photos that should no longer be public but whose old link still works after an hour, with the listings they belong to.';

revoke execute on function public.admin_overdue_listing_photos() from public, anon;
grant execute on function public.admin_overdue_listing_photos() to authenticated;

insert into private.listing_photo_moves (path, new_path)
select distinct on (photos.path) photos.path, private.new_listing_photo_path(photos.path, photos.listing_id)
from public.listing_photos as photos
join public.listings on listings.id = photos.listing_id
where listings.status <> 'approved' and listings.published_at is not null;
