begin;

create extension if not exists pgtap with schema extensions;

select plan(54);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'owner@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'other@example.test');

insert into public.listings (
  id, owner_id, status, transaction, title, street_label, city, rooms, area_m2, price, currency,
  latitude, longitude, verification, smartcheck_score, published_at
)
values
  ('c0000000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'approved', 'sale',
   'Apartament publicat', 'Str. Școlii, 1', 'Timișoara', 2, 50, 90000, 'EUR', 45.7537, 21.2087, 'physical', null, now());

insert into public.score_snapshots (id, scoring_version_id, period, status, finished_at)
select 'e0000000-0000-4000-8000-000000000001', v.id, '2026-10-01', 'superseded', now()
from public.scoring_versions v
where v.kind = 'online' and v.label = 'v1';

insert into public.online_reports (id, owner_id, city_id, location, address_text, status, scoring_version_id, snapshot_id, overall_score, result, generated_at, pdf_path)
select
  r.id::uuid,
  '11111111-1111-1111-1111-111111111111',
  c.id,
  extensions.st_point(21.2087, 45.7537, 4326)::extensions.geography,
  r.address,
  'ready',
  s.scoring_version_id,
  s.id,
  0,
  '{"schema_version": 1}',
  now(),
  r.pdf_path
from public.cities c
cross join public.score_snapshots s
cross join (
  values
    ('dabc0000-0000-4000-8000-000000000021', 'Piața Victoriei 1, Timișoara', '11111111-1111-1111-1111-111111111111/dabc0000-0000-4000-8000-000000000021.pdf'),
    ('dabc0000-0000-4000-8000-000000000022', 'Piața Victoriei 2, Timișoara', null)
) as r (id, address, pdf_path)
where c.slug = 'timisoara' and s.id = 'e0000000-0000-4000-8000-000000000001';

update public.online_reports set owner_id = '22222222-2222-2222-2222-222222222222', address_text = 'Piața Victoriei 1, Timișoara'
where id = 'dabc0000-0000-4000-8000-000000000022';

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'No automatic association');
select throws_ok($$ select smartcheck_score from public.listings $$, '42501', null, 'Authenticated cannot read score');
select throws_ok($$ select * from private.listing_smart_checks $$, '42501', null, 'Private association');
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000022', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001')) $$, '42501', null, 'Same address and coordinates but another owner');
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', null, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001')) $$, '42501', null, 'Consent required');
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, now() - interval '1 day') $$, '42501', null, 'Stale confirmation');
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'));
select ok((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001') and (select verification = 'physical' from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), 'Zero score and physical coexist');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select smartcheck_score from public.listings $$, '42501', null, 'Anon cannot read score');
select throws_ok($$ select * from private.listing_smart_checks $$, '42501', null, 'No anonymous association access');
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', null, false) $$, '42501', null, 'Anon cannot withdraw');
select ok((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), 'Public marker');
select ok(not (select to_jsonb(p) ?| array['smartcheck_score','report_id','result','owner_id'] from public.public_listings p where id = 'c0000000-0000-4000-8000-000000000001'), 'Public projection');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', null, false);
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Withdrawal');
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'));

reset role;
update public.listings set latitude = 45.75 where id = 'c0000000-0000-4000-8000-000000000001';
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Location changed');
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001')) $$, '42501', null, 'Different point');
update public.listings set latitude = 45.7537 where id = 'c0000000-0000-4000-8000-000000000001';
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Moving back does not restore permission');
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'));
update public.listings set street_label = 'Altă stradă' where id = 'c0000000-0000-4000-8000-000000000001';
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Revised location requires confirmation');
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'));
update public.online_reports set status = 'generating' where id = 'dabc0000-0000-4000-8000-000000000021';
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Non-final report');
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001')) $$, '42501', null, 'Cannot confirm a generating report');
update public.online_reports set status = 'ready' where id = 'dabc0000-0000-4000-8000-000000000021';
select private.set_test_account('11111111-1111-1111-1111-111111111111', true);
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001')) $$, '42501', null, 'Test account excluded');
select private.set_test_account('11111111-1111-1111-1111-111111111111', false);
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'));
insert into public.listings (owner_id, revision_of, transaction, title, street_label, city, rooms, area_m2, price, currency, latitude, longitude)
select owner_id, id, transaction, title, street_label, city, rooms, area_m2, price, currency, latitude, longitude
from public.listings where id = 'c0000000-0000-4000-8000-000000000001';
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Pending revision clears publication');
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001')) $$, '42501', null, 'No confirmation during revision');
delete from public.listings where revision_of = 'c0000000-0000-4000-8000-000000000001';
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Discarding revision does not republish');
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'));
update public.online_reports set overall_score = null where id = 'dabc0000-0000-4000-8000-000000000021';
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001')) $$, '42501', null, 'Missing score');
update public.online_reports set overall_score = 0, result = '{}' where id = 'dabc0000-0000-4000-8000-000000000021';
select throws_ok($$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001')) $$, '42501', null, 'Empty result');
update public.online_reports set result = '{"schema_version":1}' where id = 'dabc0000-0000-4000-8000-000000000021';
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', 'dabc0000-0000-4000-8000-000000000021', true, (select updated_at from public.listings where id = 'c0000000-0000-4000-8000-000000000001'));
delete from public.online_reports where id = 'dabc0000-0000-4000-8000-000000000021';
select is((select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'), false, 'Report deletion');

update public.listings set verification = 'smartcheck', smartcheck_score = 72
where id = 'c0000000-0000-4000-8000-000000000001';
select is(
  (select has_smart_check from public.public_listings where id = 'c0000000-0000-4000-8000-000000000001'),
  false,
  'Legacy score is not evidence'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated","user_roles":["admin"]}';
select ok(
  (select m.verification = 'none' and not (to_jsonb(m) ? 'smartcheck_score') from public.moderation_listings m where id = 'c0000000-0000-4000-8000-000000000001'),
  'Moderator still sees the listing without the score'
);
select throws_ok(
  $$ select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', null, false) $$,
  '42501', null, 'Only the listing owner can withdraw'
);

reset role;

create function pg_temp.check_public_marker(expected_verification text, expected_marker boolean, scenario text)
returns setof text
language plpgsql
as $$
declare
  previous_claims text := current_setting('request.jwt.claims');
begin
  set local role anon;
  set local request.jwt.claims = '{"role":"anon"}';
  return next ok(
    (select public.smartcheck_score(p) is null and not (to_jsonb(p) ? 'smartcheck_score')
     from public.public_listings p where p.id = 'c0000000-0000-4000-8000-000000000001'),
    current_user || ': old selection returns null and wildcard excludes the score, ' || scenario
  );
  return next is(
    (select jsonb_build_array(verification, has_smart_check) from public.public_listings
     where id = 'c0000000-0000-4000-8000-000000000001'),
    jsonb_build_array(expected_verification, expected_marker),
    'Anonymous: ' || scenario
  );
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
  return next ok(
    (select public.smartcheck_score(p) is null and not (to_jsonb(p) ? 'smartcheck_score')
     from public.public_listings p where p.id = 'c0000000-0000-4000-8000-000000000001'),
    current_user || ': old selection returns null and wildcard excludes the score, ' || scenario
  );
  return next is(
    (select jsonb_build_array(verification, has_smart_check) from public.public_listings
     where id = 'c0000000-0000-4000-8000-000000000001'),
    jsonb_build_array(expected_verification, expected_marker),
    'Unrelated account: ' || scenario
  );
  reset role;
  perform set_config('request.jwt.claims', previous_claims, true);
end;
$$;

select * from pg_temp.check_public_marker('none', false, 'Legacy verification without consent');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select verification from public.listings $$, '42501', null, 'No raw anonymous verification');
select throws_ok($$ select * from public.listings $$, '42501', null, 'No anonymous wildcard');

set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select throws_ok($$ select verification from public.listings $$, '42501', null, 'No raw third-party verification');
select throws_ok($$ select smartcheck_score from public.listings $$, '42501', null, 'No raw third-party score');
select throws_ok($$ select * from public.listings $$, '42501', null, 'No third-party wildcard');

reset role;
update public.online_reports set owner_id = '11111111-1111-1111-1111-111111111111'
where id = 'dabc0000-0000-4000-8000-000000000022';

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
select public.set_listing_smart_check(id, 'dabc0000-0000-4000-8000-000000000022', true, updated_at)
from public.listings where id = 'c0000000-0000-4000-8000-000000000001';
reset role;
select * from pg_temp.check_public_marker('none', true, 'Explicit consent on a legacy row');

set local role authenticated;
select public.set_listing_smart_check('c0000000-0000-4000-8000-000000000001', null, false);
reset role;
select * from pg_temp.check_public_marker('none', false, 'Withdrawal');

set local role authenticated;
select public.set_listing_smart_check(id, 'dabc0000-0000-4000-8000-000000000022', true, updated_at)
from public.listings where id = 'c0000000-0000-4000-8000-000000000001';
reset role;
delete from public.online_reports where id = 'dabc0000-0000-4000-8000-000000000022';
select * from pg_temp.check_public_marker('none', false, 'Report deletion');

update public.listings set verification = 'physical', smartcheck_score = null
where id = 'c0000000-0000-4000-8000-000000000001';
select * from pg_temp.check_public_marker('physical', false, 'Physical verification remains independent');

select * from finish();
rollback;
