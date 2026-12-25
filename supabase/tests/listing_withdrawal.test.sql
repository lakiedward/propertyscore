begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

delete from private.listing_photo_moves;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', 'owner@example.test', '{}'),
  ('22222222-2222-2222-2222-222222222222', 'other@example.test', '{}'),
  ('33333333-3333-3333-3333-333333333333', 'admin@example.test', '{}');
insert into public.user_roles (user_id, role) values ('33333333-3333-3333-3333-333333333333', 'admin');

insert into public.listings (
  id, owner_id, status, transaction, title, street_label, city, rooms, area_m2, price, currency,
  latitude, longitude, description, floor, submitted_at, decided_at, published_at
)
select
  ('f0000000-0000-4000-8000-00000000000' || n)::uuid, '11111111-1111-1111-1111-111111111111',
  status::public.listing_status, 'sale', 'Original ' || n, 'Str. Școlii, 1', 'Timișoara', 3, 76, 142000, 'EUR',
  45.75, 21.22, 'Descriere', 2, now(), now(), case when status = 'approved' then now() end
from (values (1, 'approved'), (2, 'approved'), (3, 'approved'), (4, 'pending_approval'), (5, 'blocked'),
  (6, 'approved'), (7, 'approved'), (8, 'draft')) as rows (n, status);

insert into public.listing_photos (listing_id, owner_id, path, position)
select listings.id, listings.owner_id, listings.owner_id || '/' || listings.id || '/' || n || '.webp', n
from public.listings
cross join generate_series(0, 1) as n
where listings.owner_id = '11111111-1111-1111-1111-111111111111';

create function pg_temp.listing(n integer) returns uuid language sql as $$
  select ('f0000000-0000-4000-8000-00000000000' || n)::uuid;
$$;
create function pg_temp.photo(n integer, photo integer) returns text language sql as $$
  select '11111111-1111-1111-1111-111111111111/' || pg_temp.listing(n) || '/' || photo || '.webp';
$$;

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok(
  $$ select public.withdraw_listing('f0000000-0000-4000-8000-000000000001') $$, '42501', null,
  'Visitors cannot withdraw a listing'
);
select throws_ok(
  $$ select public.delete_listing('f0000000-0000-4000-8000-000000000001') $$, '42501', null,
  'Visitors cannot delete a listing'
);
select throws_ok(
  $$ select * from public.admin_overdue_listing_photos() $$, '42501', null,
  'Visitors cannot read the photos that are still public'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated", "user_roles": ["user"]}';
select throws_ok(
  $$ select public.withdraw_listing('f0000000-0000-4000-8000-000000000001') $$, 'P0001', 'listing_not_found',
  'Somebody else cannot withdraw the listing'
);
select throws_ok(
  $$ select public.withdraw_listing('f0000000-0000-4000-8000-0000000000ff') $$, 'P0001', 'listing_not_found',
  'A listing that does not exist gets the same answer'
);
select throws_ok(
  $$ select public.delete_listing('f0000000-0000-4000-8000-000000000008') $$, 'P0001', 'listing_not_found',
  'Somebody else cannot delete the draft'
);
select throws_ok(
  $$ select * from public.admin_overdue_listing_photos() $$, '42501', 'forbidden',
  'Only admins read the photos that are still public'
);

set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated", "user_roles": ["user"]}';
select is(public.withdraw_listing(pg_temp.listing(1)), 'draft'::public.listing_status, 'The owner withdraws an approved listing');
select is(public.withdraw_listing(pg_temp.listing(1)), 'draft'::public.listing_status, 'A second press changes nothing');
select is(public.withdraw_listing(pg_temp.listing(4)), 'pending_approval'::public.listing_status, 'A listing in review stays in review');
select is(public.withdraw_listing(pg_temp.listing(5)), 'blocked'::public.listing_status, 'A blocked listing stays blocked');
select results_eq(
  $$ select status, title, published_at from public.my_listings where id = pg_temp.listing(1) $$,
  $$ values ('draft'::public.listing_status, 'Original 1'::text, null::timestamptz) $$,
  'The owner keeps the listing as a draft'
);
select is(
  (select count(*)::int from public.listing_photos where listing_id = pg_temp.listing(1)), 2,
  'The draft keeps its photos'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is(
  (select count(*)::int from public.public_listings where id = pg_temp.listing(1)), 0,
  'Visitors no longer see the listing'
);
select is(
  (select count(*)::int from public.listing_photos where listing_id = pg_temp.listing(1)), 0,
  'Visitors no longer see its photos'
);
reset role;

select is(
  (select count(*)::int from private.listing_photo_moves
   where path in (pg_temp.photo(1, 0), pg_temp.photo(1, 1))
     and new_path like '11111111-1111-1111-1111-111111111111/' || pg_temp.listing(1) || '/%.webp'
     and new_path <> path),
  2,
  'Each photo of the withdrawn listing waits for a new file name'
);

select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated", "user_roles": ["user"]}', true);
create temp table opened as
  select 2 as n, public.start_listing_revision(pg_temp.listing(2)) as id
  union all select 3, public.start_listing_revision(pg_temp.listing(3));

update public.listings set title = 'Nou ' || opened.n, price = 99000, public_street = null
from opened where listings.id = opened.id;
delete from public.listing_photos using opened
where listing_photos.listing_id = opened.id and opened.n = 2 and path = pg_temp.photo(2, 0);
select is(
  (select count(*)::int from private.listing_photo_moves where path = pg_temp.photo(2, 0)), 0,
  'A photo removed only from the changes keeps its file while the public listing uses it'
);
update public.listings set status = 'pending_approval', submitted_at = now() from opened where listings.id = opened.id;

select set_config('request.jwt.claims', '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated", "user_roles": ["admin"]}', true);
select lives_ok(
  $$ select public.decide_listing((select id from opened where n = 3), 'rejected', '{photos}', 'Alte poze') $$,
  'The changes of the third listing are rejected'
);

select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated", "user_roles": ["user"]}', true);
select is(public.withdraw_listing(pg_temp.listing(2)), 'draft'::public.listing_status, 'A listing with changes in review can be withdrawn');
select is(public.withdraw_listing(pg_temp.listing(3)), 'draft'::public.listing_status, 'A listing with rejected changes can be withdrawn');
select results_eq(
  $$ select id, title, price from public.listings where id in (pg_temp.listing(2), pg_temp.listing(3)) order by id $$,
  $$ values (pg_temp.listing(2), 'Nou 2'::text, 99000::numeric), (pg_temp.listing(3), 'Nou 3'::text, 99000::numeric) $$,
  'The draft has the latest changes of the owner'
);
select is(
  (select count(*)::int from public.listings join opened on opened.id = listings.id), 0,
  'No changes are left in the queue of the admin'
);
select is(
  (select array_agg(path) from public.listing_photos where listing_id = pg_temp.listing(2)),
  array[pg_temp.photo(2, 1)],
  'A photo the owner removed does not come back'
);
select results_eq(
  $$ select path, new_path is null from private.listing_photo_moves
     where path in (pg_temp.photo(2, 0), pg_temp.photo(2, 1)) order by path $$,
  $$ values (pg_temp.photo(2, 0), true), (pg_temp.photo(2, 1), false) $$,
  'The removed photo is deleted and the kept one is renamed'
);
select results_eq(
  $$ select decision, message from public.listing_decisions where listing_id = pg_temp.listing(3) $$,
  $$ values ('rejected'::public.listing_decision, 'Alte poze'::text) $$,
  'The reason of the rejection stays with the draft'
);

select set_config('request.jwt.claims', '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated", "user_roles": ["admin"]}', true);
select throws_ok(
  $$ select public.decide_listing((select id from opened where n = 2), 'approved', '{}', null) $$,
  'P0001', 'listing_not_found',
  'An admin cannot publish changes of a withdrawn listing'
);
select throws_ok(
  $$ update public.listings set status = 'draft' where id = pg_temp.listing(6) $$, 'P0001', 'listing_invalid_transition',
  'Nothing but a withdrawal turns a public listing into a draft'
);
select lives_ok(
  $$ select public.decide_listing(pg_temp.listing(6), 'rejected', '{photos}', 'Alte poze') $$,
  'An admin rejects a public listing'
);
select is(
  (select count(*)::int from private.listing_photo_moves
   where path in (pg_temp.photo(6, 0), pg_temp.photo(6, 1)) and new_path is not null),
  2,
  'The photos of a rejected listing get new file names too'
);

select is((select path from private.next_listing_photo_move(null)), pg_temp.photo(1, 0), 'The worker starts with the first photo');
select is((select path from private.next_listing_photo_move(pg_temp.photo(1, 0))), pg_temp.photo(1, 1), 'The worker goes on after a photo');
create temp table target as select new_path from private.listing_photo_moves where path = pg_temp.photo(1, 0);
select lives_ok($$ select private.finish_listing_photo_move(pg_temp.photo(1, 0)) $$, 'The worker reports a renamed file');
select is(
  (select path from public.listing_photos where listing_id = pg_temp.listing(1) and position = 0),
  (select new_path from target),
  'The photo points to its new file'
);
select is(
  (select photo_path from public.listings where id = pg_temp.listing(1)), (select new_path from target),
  'The cover follows the new file'
);
select is(
  (select count(*)::int from private.listing_photo_moves where path = pg_temp.photo(1, 0)), 0,
  'A finished photo leaves the list'
);

create temp table lost as select new_path from private.listing_photo_moves where path = pg_temp.photo(1, 1);
delete from public.listing_photos where path = pg_temp.photo(1, 1);
select private.finish_listing_photo_move(pg_temp.photo(1, 1));
select is(
  (select count(*)::int from private.listing_photo_moves
   where new_path is null and path in (pg_temp.photo(1, 1), (select new_path from lost))),
  2,
  'When the owner removed the photo meanwhile, both files are left for deletion'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated", "user_roles": ["user"]}';
select throws_ok(
  $$ select public.delete_listing(pg_temp.listing(7)) $$, 'P0001', 'listing_invalid_transition',
  'A public listing is withdrawn before it is deleted'
);
select throws_ok(
  $$ select public.delete_listing(pg_temp.listing(5)) $$, 'P0001', 'listing_invalid_transition',
  'A blocked listing cannot be deleted by its owner'
);
select lives_ok($$ select public.delete_listing(pg_temp.listing(8)) $$, 'The owner deletes a draft');
reset role;
select is((select count(*)::int from public.listings where id = pg_temp.listing(8)), 0, 'The draft is gone');
select is(
  (select count(*)::int from private.listing_photo_moves
   where path in (pg_temp.photo(8, 0), pg_temp.photo(8, 1)) and new_path is null),
  2,
  'The files of a deleted draft are left for deletion'
);

delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select is(
  (select count(*)::int from private.listing_photo_moves where path in (pg_temp.photo(7, 0), pg_temp.photo(7, 1)) and new_path is null),
  2,
  'Deleting the account leaves the files of its public listings for deletion'
);

update private.listing_photo_moves set created_at = now() - interval '2 hours'
where path in (pg_temp.photo(7, 0), pg_temp.photo(7, 1));
set local role authenticated;
set local request.jwt.claims = '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated", "user_roles": ["admin"]}';
select results_eq(
  $$ select photo_count, listing_ids from public.admin_overdue_listing_photos() $$,
  $$ values (2, array[pg_temp.listing(7)]) $$,
  'An admin sees the photos that are still public after an hour'
);

select * from finish();
rollback;
