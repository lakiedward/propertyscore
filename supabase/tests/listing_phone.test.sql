begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

insert into auth.users (id, email, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', 'owner@example.test', '{"phone": "+40722000001"}'),
  ('22222222-2222-2222-2222-222222222222', 'buyer@example.test', '{}'),
  ('33333333-3333-3333-3333-333333333333', 'admin@example.test', '{}');
insert into public.user_roles (user_id, role) values ('33333333-3333-3333-3333-333333333333', 'admin');
update public.profiles set phone = '+40722000001' where id = '11111111-1111-1111-1111-111111111111';

insert into public.listings (
  id, owner_id, status, transaction, title, street_label, city, rooms, area_m2, price, currency,
  latitude, longitude, submitted_at, decided_at, published_at
)
select
  ('f0000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '11111111-1111-1111-1111-111111111111',
  'approved', 'sale', 'Anunț ' || n, 'Str. Școlii, 1', 'Timișoara', 3, 76, 142000, 'EUR', 45.75, 21.22, now(), now(), now()
from generate_series(1, 33) as n;

create function pg_temp.listing(n integer) returns uuid language sql as $$
  select ('f0000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid;
$$;
create function pg_temp.sign_in(person text) returns void language sql as $$
  select set_config('request.jwt.claims', case person
    when 'owner' then '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated", "user_roles": ["user"]}'
    when 'buyer' then '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated", "user_roles": ["user"]}'
    when 'admin' then '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated", "user_roles": ["admin"]}'
    else '{"role": "anon"}' end, true);
$$;

set local role anon;
select pg_temp.sign_in('visitor');
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(1)) $$, '42501', null, 'A visitor without an account gets no number');
select throws_ok($$ select public.set_listing_phone_visibility(pg_temp.listing(1), true, 'v1') $$, '42501', null, 'A visitor cannot change the choice');
select is((select has_phone from public.public_listings where id = pg_temp.listing(1)), false, 'The phone is off at first');

set local role authenticated;
select pg_temp.sign_in('buyer');
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(1)) $$, 'P0001', 'listing_phone_hidden', 'No number while the choice is off');
select throws_ok($$ select public.set_listing_phone_visibility(pg_temp.listing(1), true, 'v1') $$, 'P0001', 'listing_not_found', 'Somebody else cannot turn the phone on');
select throws_ok($$ select public.hold_listing_phone(pg_temp.listing(1)) $$, '42501', 'forbidden', 'Only an admin can stop a number');
select throws_ok($$ select public.release_listing_phone(pg_temp.listing(1)) $$, '42501', 'forbidden', 'Only an admin can release a number');
select throws_ok($$ select * from private.listing_phone_views $$, '42501', null, 'Nobody reads who asked for a number');

select pg_temp.sign_in('owner');
select throws_ok($$ select public.set_listing_phone_visibility(pg_temp.listing(1), true) $$, 'P0001', 'listing_phone_text_version_invalid', 'Turning the phone on names the text the owner saw');
select is(public.set_listing_phone_visibility(pg_temp.listing(1), true, 'v1'), true, 'The owner turns the phone on');
select results_eq(
  $$ select phone_shown, phone_held from public.my_listings where id in (pg_temp.listing(1), pg_temp.listing(2)) order by id $$,
  $$ values (true, false), (false, false) $$,
  'The owner sees the choice of each listing'
);
select is(public.get_listing_phone(pg_temp.listing(1)), '+40722000001', 'The owner can open their own number');

select pg_temp.sign_in('buyer');
select is(public.get_listing_phone(pg_temp.listing(1)), '+40722000001', 'A signed-in buyer gets the number');
select is(public.get_listing_phone(pg_temp.listing(1)), '+40722000001', 'And can open it again');
reset role;
select results_eq(
  $$ select viewer_id, listing_id from private.listing_phone_views $$,
  $$ values ('22222222-2222-2222-2222-222222222222'::uuid, pg_temp.listing(1)) $$,
  'Only the buyer counts, once for each listing'
);
select ok(
  (select shown_at is not null and hidden_at is null and text_version = 'v1' from private.listing_phone_choices where listing_id = pg_temp.listing(1)),
  'The choice keeps its date and the version of the text'
);

update public.profiles set phone = '+40722000002' where id = '11111111-1111-1111-1111-111111111111';
set local role authenticated;
select is(public.get_listing_phone(pg_temp.listing(1)), '+40722000002', 'A new number of the account replaces the old one');
reset role;
update public.profiles set phone = null where id = '11111111-1111-1111-1111-111111111111';
set local role anon;
select is((select has_phone from public.public_listings where id = pg_temp.listing(1)), false, 'Without a number in the account the button goes away');
set local role authenticated;
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(1)) $$, 'P0001', 'listing_phone_hidden', 'And there is nothing to open');
select pg_temp.sign_in('owner');
select throws_ok($$ select public.set_listing_phone_visibility(pg_temp.listing(2), true, 'v1') $$, 'P0001', 'listing_phone_missing', 'The phone cannot be turned on without a number');
reset role;
update public.profiles set phone = '+40722000001' where id = '11111111-1111-1111-1111-111111111111';

set local role authenticated;
create temp table opened as select public.start_listing_revision(pg_temp.listing(1)) as id;
select is((select phone_shown from public.my_listings where id = (select id from opened)), true, 'Changes in progress show the choice of the original');
select is(public.set_listing_phone_visibility((select id from opened), false), false, 'The owner turns the phone off while editing');
select is((select phone_shown from public.my_listings where id = pg_temp.listing(1)), false, 'It is off in the public listing at once');
select pg_temp.sign_in('buyer');
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(1)) $$, 'P0001', 'listing_phone_hidden', 'A page that is still open gets no number any more');
reset role;
select ok((select hidden_at is not null from private.listing_phone_choices where listing_id = pg_temp.listing(1)), 'The date it was turned off is kept');
update public.listings set status = 'pending_approval', submitted_at = now() where id = (select id from opened);
select pg_temp.sign_in('admin');
select public.decide_listing((select id from opened), 'approved', '{}', null);
select is((select private.has_listing_phone(pg_temp.listing(1))), false, 'Approving older changes does not turn the phone on again');

select pg_temp.sign_in('owner');
select public.set_listing_phone_visibility(pg_temp.listing(n), true, 'v2') from generate_series(1, 33) as n;
delete from private.listing_phone_views;
set local role authenticated;
select pg_temp.sign_in('buyer');
select is(
  (select count(public.get_listing_phone(pg_temp.listing(n)))::int from generate_series(1, 30) as n), 30,
  'Thirty different listings can be opened'
);
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(31)) $$, 'P0001', 'listing_phone_limit', 'The next one waits');
select is(public.get_listing_phone(pg_temp.listing(30)), '+40722000001', 'A listing already opened still works');
reset role;
update private.listing_phone_views set viewed_at = now() - interval '23 hours' where listing_id = pg_temp.listing(1);
set local role authenticated;
select is(public.get_listing_phone(pg_temp.listing(31)), '+40722000001', 'After 23 hours there is room again');
reset role;
select is((select count(*)::int from private.listing_phone_views where listing_id = pg_temp.listing(1)), 0, 'The old row is gone');
update private.listing_phone_views set viewed_at = now() - interval '23 hours' where listing_id in (pg_temp.listing(2), pg_temp.listing(3));
select is(private.purge_listing_phone_views(), 2, 'The worker deletes the old rows of everybody');

set local role authenticated;
select pg_temp.sign_in('admin');
select lives_ok($$ select public.hold_listing_phone(pg_temp.listing(1)) $$, 'An admin stops the number');
select is((select count(*)::int from public.public_listings where id = pg_temp.listing(1)), 1, 'The listing stays public');
select is((select phone_held from public.moderation_listings where id = pg_temp.listing(1)), true, 'The admin sees that the number is stopped');
select pg_temp.sign_in('buyer');
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(30)) $$, 'P0001', 'listing_phone_hidden', 'The number is off in every listing of the owner');
select pg_temp.sign_in('owner');
select throws_ok($$ select public.set_listing_phone_visibility(pg_temp.listing(1), true, 'v2') $$, 'P0001', 'listing_phone_held', 'The owner cannot turn the same number on again');
update public.profiles set phone = '+40722000003' where id = '11111111-1111-1111-1111-111111111111';
select is(public.set_listing_phone_visibility(pg_temp.listing(1), true, 'v2'), true, 'Another number can be shown');
update public.profiles set phone = '+40722000001' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.sign_in('buyer');
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(1)) $$, 'P0001', 'listing_phone_hidden', 'Going back to the stopped number shows nothing');
select pg_temp.sign_in('owner');
select public.set_listing_phone_visibility(pg_temp.listing(1), false);
select pg_temp.sign_in('admin');
select lives_ok($$ select public.release_listing_phone(pg_temp.listing(1)) $$, 'An admin releases the number');
select pg_temp.sign_in('owner');
select is((select phone_shown from public.my_listings where id = pg_temp.listing(1)), false, 'It stays off until the owner turns it on');
select is(public.set_listing_phone_visibility(pg_temp.listing(1), true, 'v2'), true, 'The owner can turn it on again');

select public.withdraw_listing(pg_temp.listing(1));
select pg_temp.sign_in('buyer');
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(1)) $$, 'P0001', 'listing_unavailable', 'A withdrawn listing gives no number');
select throws_ok($$ select public.get_listing_phone('f0000000-0000-4000-8000-0000000000ff') $$, 'P0001', 'listing_unavailable', 'A listing that does not exist gets the same answer');
select pg_temp.sign_in('admin');
select lives_ok($$ select public.block_user('11111111-1111-1111-1111-111111111111', 'Test') $$, 'An admin blocks the owner');
select pg_temp.sign_in('buyer');
select throws_ok($$ select public.get_listing_phone(pg_temp.listing(5)) $$, 'P0001', 'listing_unavailable', 'A blocked owner gives no number');

select * from finish();
rollback;
