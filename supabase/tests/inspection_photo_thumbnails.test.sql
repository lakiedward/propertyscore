begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

update public.inspections
set status = 'in_progress', started_at = now(),
  form_version_id = (select id from public.inspection_form_versions where status = 'published'),
  consent_version_id = (select id from public.consent_versions where status = 'published')
where id = 'd0000000-0000-4000-8000-000000000005';

select set_config('storage.allow_delete_query', 'true', true);

create function pg_temp.upload(p_names text[]) returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata)
  select 'inspection-media', 'd0000000-0000-4000-8000-000000000005/question/' || name,
    case when name like '%.mp4' then '{"mimetype": "video/mp4", "size": 1000}' else '{"mimetype": "image/webp", "size": 1000}' end::jsonb
  from unnest(p_names) as name;
$$;

create function pg_temp.register(p_name text, p_kind public.inspection_media_kind) returns uuid language sql as $$
  select public.add_inspection_media(
    'd0000000-0000-4000-8000-000000000005',
    (select id from public.inspection_form_questions where key = 'struct-1'
     and form_version_id = (select id from public.inspection_form_versions where status = 'published')),
    p_kind, 'd0000000-0000-4000-8000-000000000005/question/' || p_name,
    case p_kind when 'video' then 'video/mp4' else 'image/webp' end, 1000
  );
$$;

create function pg_temp.delete_files(p_names text[]) returns text[] language sql as $$
  with deleted as (
    delete from storage.objects
    where bucket_id = 'inspection-media'
      and name in (select 'd0000000-0000-4000-8000-000000000005/question/' || file from unnest(p_names) as file)
    returning substr(name, 47) as file
  )
  select coalesce(array_agg(file order by file collate "C"), '{}') from deleted;
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000005", "role": "authenticated", "user_roles": ["inspector"]}';

select pg_temp.upload(array['saved.webp', 'saved-thumb.webp']);
select lives_ok($$ select pg_temp.register('saved.webp', 'photo') $$, 'A photo is registered as before');
select is(
  pg_temp.delete_files(array['saved.webp', 'saved-thumb.webp']), '{}',
  'A registered photo keeps both files when the app missed the answer and cleans up'
);

select pg_temp.upload(array['lost.webp', 'lost-thumb.webp']);
select is(
  pg_temp.delete_files(array['lost.webp', 'lost-thumb.webp']), array['lost-thumb.webp', 'lost.webp'],
  'A photo that never got registered loses both files'
);

select lives_ok(
  $$ select public.remove_inspection_media(id) from public.inspection_media where path like '%/question/saved.webp' $$,
  'A photo is taken out as before'
);
select is(
  pg_temp.delete_files(array['saved.webp', 'saved-thumb.webp']), array['saved-thumb.webp', 'saved.webp'],
  'A photo taken out of the visit loses both files'
);

select pg_temp.upload(array['own-thumb.webp', 'clip.mp4', 'clip-thumb.webp', 'dot.webp', 'dot-thumbxwebp']);
select lives_ok(
  $$ select pg_temp.register('own-thumb.webp', 'photo'), pg_temp.register('clip.mp4', 'video'), pg_temp.register('dot.webp', 'photo') $$,
  'Other photos and videos are registered'
);
select is(
  pg_temp.delete_files(array['own-thumb.webp']), '{}',
  'A registered photo stays even when its own name ends like a thumbnail'
);
select is(pg_temp.delete_files(array['clip.mp4']), '{}', 'A registered video stays');
select is(
  pg_temp.delete_files(array['clip-thumb.webp', 'dot-thumbxwebp']), array['clip-thumb.webp', 'dot-thumbxwebp'],
  'Only the thumbnail of a registered photo is kept'
);

select pg_temp.upload(array['other.webp', 'other-thumb.webp']);
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000006", "role": "authenticated", "user_roles": ["inspector"]}';
select is(
  pg_temp.delete_files(array['other.webp', 'other-thumb.webp']), '{}', 'Another inspector deletes nothing'
);
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000003", "role": "authenticated", "user_roles": ["user"]}';
select is(
  pg_temp.delete_files(array['other.webp', 'other-thumb.webp']), '{}', 'The client deletes nothing'
);

select * from finish();
rollback;
