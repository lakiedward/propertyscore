begin;

create extension if not exists pgtap with schema extensions;

select plan(20);

create function pg_temp.status() returns text language sql as $$
  select concat_ws(' ', is_paused, overdue_count) from private.unused_inspection_file_status();
$$;

create function pg_temp.add_signatures(p_count integer, p_age interval) returns void language sql as $$
  insert into storage.objects (bucket_id, name, created_at)
  select 'inspection-media', 'd0000000-0000-4000-8000-000000000001/signature/' || gen_random_uuid() || '.png', now() - p_age
  from generate_series(1, p_count);
$$;

create function pg_temp.switched(p_age interval) returns void language plpgsql as $$
begin
  alter table private.inspection_file_cleanup disable trigger inspection_file_cleanup_set_switched_at;
  update private.inspection_file_cleanup set switched_at = now() - p_age;
  alter table private.inspection_file_cleanup enable trigger inspection_file_cleanup_set_switched_at;
end;
$$;

select ok(
  not has_function_privilege('anon', 'private.unused_inspection_file_status()', 'execute')
    and not has_function_privilege('authenticated', 'private.unused_inspection_file_status()', 'execute'),
  'No account calls the internal status'
);
select ok(
  not has_function_privilege('anon', 'public.admin_unused_inspection_file_status()', 'execute'),
  'Visitors cannot ask for the status'
);

select pg_temp.switched('10 days');
select is(pg_temp.status(), 'f 0', 'Nothing to report without files');
select pg_temp.add_signatures(1, '47 hours');
select is(pg_temp.status(), 'f 0', 'A file that waits for less than a day is not reported');
select pg_temp.add_signatures(1, '49 hours');
select is(pg_temp.status(), 'f 1', 'One file that waits for more than a day is reported');
select pg_temp.add_signatures(19, '3 days');
select is(pg_temp.status(), 'f 20', 'Every such file is counted');

select pg_temp.switched('24 hours');
select is(pg_temp.status(), 'f 0', 'Nothing is reported in the first day after the switch is turned back');
select pg_temp.switched('25 hours');
select is(pg_temp.status(), 'f 20', 'Files still there a day after the switch are reported');

update private.inspection_file_cleanup set is_paused = true;
select is(pg_temp.status(), 't 0', 'A paused deletion reports the pause and no file');
select is(
  (select switched_at from private.unused_inspection_file_status()), now(), 'The pause keeps its time'
);
select pg_temp.switched('2 days');
update private.inspection_file_cleanup set is_paused = true;
select is(
  (select switched_at from private.unused_inspection_file_status()), now() - interval '2 days',
  'Touching the row does not move the time of the pause'
);
update private.inspection_file_cleanup set switched_at = now() - interval '9 days';
select is(
  (select switched_at from private.unused_inspection_file_status()), now() - interval '2 days',
  'The time cannot be set by hand'
);
update private.inspection_file_cleanup set is_paused = false;
select is(
  (select switched_at from private.unused_inspection_file_status()), now(), 'The end of the pause keeps its time too'
);
select is(pg_temp.status(), 'f 0', 'Files kept during a pause are not reported at once');

select pg_temp.switched('10 days');
update storage.objects set created_at = now() - interval '3 days' where bucket_id = 'inspection-media';
select pg_temp.add_signatures(1000, '3 days');
select is(pg_temp.status(), 'f 1000', 'The count stops after 1000 files');

set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000004", "role": "authenticated", "user_roles": ["admin"]}';
select is(
  (select concat_ws(' ', is_paused, overdue_count) from public.admin_unused_inspection_file_status()), 'f 1000',
  'An administrator reads the status'
);
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000003", "role": "authenticated", "user_roles": ["user"]}';
select throws_ok('select * from public.admin_unused_inspection_file_status()', '42501', 'forbidden', 'A client cannot');
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000005", "role": "authenticated", "user_roles": ["inspector"]}';
select throws_ok('select * from public.admin_unused_inspection_file_status()', '42501', 'forbidden', 'An inspector cannot');
reset role;
insert into private.test_accounts (user_id) values ('a0000000-0000-4000-8000-000000000004');
set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000004", "role": "authenticated", "user_roles": ["admin"]}';
select is_empty('select * from public.admin_unused_inspection_file_status()', 'A test administrator gets no row');
reset role;

delete from private.inspection_file_cleanup;
select is_empty('select * from private.unused_inspection_file_status()', 'Without the switch row there is no status');

select * from finish();
rollback;
