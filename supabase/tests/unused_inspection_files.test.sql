begin;

create extension if not exists pgtap with schema extensions;

select plan(38);

create temporary table fixture as
select
  'd0000000-0000-4000-8000-000000000005'::uuid as id,
  'd0000000-0000-4000-8000-000000000001'::uuid as other_id,
  (select q.id from public.inspection_form_questions q join public.inspection_form_versions v on v.id = q.form_version_id
   where v.status = 'published' and q.key = 'struct-1') as question_id,
  (select v.id from public.inspection_form_versions v where v.status = 'published') as form_version_id,
  (select v.id from public.consent_versions v where v.status = 'published') as consent_version_id;

create function pg_temp.set_visit(p_id uuid, p_status public.inspection_status, p_cancelled_at timestamptz default null)
returns void language sql as $$
  update public.inspections
  set status = p_status, cancelled_at = p_cancelled_at,
    inspector_id = case when p_status in ('inspector_assigned', 'in_progress', 'completed')
      then 'a0000000-0000-4000-8000-000000000005'::uuid end,
    started_at = case when p_status in ('in_progress', 'completed') then now() end,
    submitted_at = case when p_status = 'completed' then now() end,
    review_status = case when p_status = 'completed' then 'submitted' else 'not_submitted' end::public.inspection_review_status,
    form_version_id = case when p_status in ('scheduled', 'inspector_assigned') then null else (select form_version_id from fixture) end,
    consent_version_id = case when p_status in ('scheduled', 'inspector_assigned') then null else (select consent_version_id from fixture) end
  where id = p_id;
$$;

create function pg_temp.add_file(p_id uuid, p_file text, p_created_at timestamptz default now()) returns void language sql as $$
  insert into storage.objects (bucket_id, name, created_at) values ('inspection-media', p_id::text || '/' || p_file, p_created_at);
$$;

create function pg_temp.leftovers() returns text[] language plpgsql as $$
declare
  found_files text[] := '{}';
  cursor_path text;
begin
  loop
    select path into cursor_path from private.next_unused_inspection_file(cursor_path);
    exit when cursor_path is null;
    found_files := found_files || substr(cursor_path, 38);
  end loop;
  return found_files;
end;
$$;

select ok(
  (select relrowsecurity from pg_class where oid = 'private.inspection_file_cleanup'::regclass), 'The switch has RLS'
);
select ok(
  not has_table_privilege('anon', 'private.inspection_file_cleanup', 'select, insert, update, delete')
    and not has_table_privilege('authenticated', 'private.inspection_file_cleanup', 'select, insert, update, delete'),
  'No account reads or changes the switch'
);
select ok(
  not has_function_privilege('anon', 'private.next_unused_inspection_file(text)', 'execute')
    and not has_function_privilege('authenticated', 'private.next_unused_inspection_file(text)', 'execute'),
  'No account lists the files'
);
select throws_ok(
  $$ insert into private.inspection_file_cleanup (id) values (false) $$, '23514', null, 'The switch has a single row'
);

select pg_temp.add_file((select id from fixture), 'signature/used.png');
select pg_temp.add_file((select id from fixture), 'signature/unused.png');
select pg_temp.add_file((select id from fixture), 'question/saved.webp');
select pg_temp.add_file((select id from fixture), 'question/saved-thumb.webp');
select pg_temp.add_file((select id from fixture), 'question/lost.webp');
select pg_temp.add_file((select id from fixture), 'question/lost-thumb.webp');
select pg_temp.add_file((select id from fixture), 'question/removed-thumb.webp');
select pg_temp.add_file((select id from fixture), 'question/saved.mp4');
select pg_temp.add_file((select id from fixture), 'question/lost.mp4');
select pg_temp.add_file((select other_id from fixture), 'question/other.webp');
insert into storage.objects (bucket_id, name)
select 'online-report-pdfs', id::text || '/question/report.pdf' from fixture;

insert into public.inspection_consents (
  inspection_id, consent_version_id, language, signer_name, signature_path, sections_snapshot
)
select id, consent_version_id, 'ro', 'Ion Țurcanu', id::text || '/signature/used.png', '[]' from fixture;
insert into public.inspection_media (inspection_id, question_id, kind, path, mime_type, size_bytes)
select id, question_id, 'photo'::public.inspection_media_kind, id::text || '/question/saved.webp', 'image/webp', 1000 from fixture
union all
select id, question_id, 'video', id::text || '/question/saved.mp4', 'video/mp4', 1000 from fixture;

select pg_temp.set_visit((select other_id from fixture), 'scheduled');
select pg_temp.set_visit((select id from fixture), 'inspector_assigned');
select is(pg_temp.leftovers(), '{}', 'An assigned visit keeps every file');
select pg_temp.set_visit((select id from fixture), 'in_progress');
select is(pg_temp.leftovers(), '{}', 'A started visit keeps every file');
select pg_temp.set_visit((select id from fixture), 'completed');
select is(pg_temp.leftovers(), '{}', 'A submitted visit keeps every file');
select pg_temp.set_visit((select id from fixture), 'cancelled', now() - interval '59 minutes');
select is(pg_temp.leftovers(), '{}', 'Nothing is deleted in the first hour');

select pg_temp.set_visit((select id from fixture), 'cancelled', now() - interval '1 hour');
select is(
  pg_temp.leftovers(),
  array[
    'question/lost-thumb.webp', 'question/lost.mp4', 'question/lost.webp', 'question/removed-thumb.webp',
    'signature/unused.png'
  ],
  'Only the unregistered files of the cancelled visit are left to delete'
);
select ok(
  not 'question/saved-thumb.webp' = any(pg_temp.leftovers()), 'The thumbnail of a registered photo stays'
);
select ok(
  not 'signature/used.png' = any(pg_temp.leftovers()), 'The signature of the saved consent stays'
);
select ok(
  not 'question/other.webp' = any(pg_temp.leftovers()), 'A file of a visit that was not cancelled stays'
);
select is(
  (select bool_or(is_overdue) from private.next_unused_inspection_file(null)), false, 'A new leftover is not overdue'
);

select pg_temp.add_file((select id from fixture), 'question/late.mp4');
select ok(
  'question/late.mp4' = any(pg_temp.leftovers()), 'An upload that ends after the cancellation is found too'
);

update private.inspection_file_cleanup set is_paused = true;
select is(pg_temp.leftovers(), '{}', 'The switch stops every deletion');
update private.inspection_file_cleanup set is_paused = false;
select is(cardinality(pg_temp.leftovers()), 6, 'The deletions go on after the switch is turned back');
delete from private.inspection_file_cleanup;
select is(pg_temp.leftovers(), '{}', 'Without the switch row nothing is deleted');
insert into private.inspection_file_cleanup default values;

select pg_temp.set_visit((select id from fixture), 'cancelled', now() - interval '2 days');
select is(
  (select is_overdue from private.next_unused_inspection_file((select id::text || '/question/lo' from fixture))), false,
  'A file that arrived now is not overdue, even for an old cancellation'
);
update storage.objects set created_at = now() - interval '26 hours'
where name = (select id::text || '/question/lost-thumb.webp' from fixture);
select is(
  (select is_overdue from private.next_unused_inspection_file((select id::text || '/question/lo' from fixture))), true,
  'A file left for more than a day is overdue'
);
select is(
  (select path from private.next_unused_inspection_file((select id::text || '/signature/unused.png' from fixture))), null,
  'The search ends after the last file'
);

select has_trigger(
  'private', 'inspection_file_cleanup', 'inspection_file_cleanup_set_updated_at', 'The switch keeps the time of its last change'
);

select pg_temp.add_file((select id from fixture), 'question/elsewhere.webp');
select pg_temp.add_file((select id from fixture), 'question/elsewhere-thumb.webp');
select pg_temp.add_file((select id from fixture), 'signature/elsewhere.png');
insert into public.inspection_media (inspection_id, question_id, kind, path, mime_type, size_bytes)
select other_id, question_id, 'photo', id::text || '/question/elsewhere.webp', 'image/webp', 1000 from fixture;
insert into public.inspection_consents (
  inspection_id, consent_version_id, language, signer_name, signature_path, sections_snapshot
)
select other_id, consent_version_id, 'ro', 'Ion Țurcanu', id::text || '/signature/elsewhere.png', '[]' from fixture;
select ok(
  not (pg_temp.leftovers() && array['question/elsewhere.webp', 'question/elsewhere-thumb.webp']),
  'A photo registered to another visit stays, with its thumbnail'
);
select ok(
  not 'signature/elsewhere.png' = any(pg_temp.leftovers()), 'A signature used in the consent of another visit stays'
);

select pg_temp.add_file((select id from fixture), 'question/own-thumb.webp');
select pg_temp.add_file((select id from fixture), 'question/odd-thumbxwebp');
select pg_temp.add_file((select id from fixture), 'question/odd-thumb.webp.mp4');
insert into public.inspection_media (inspection_id, question_id, kind, path, mime_type, size_bytes)
select id, question_id, 'photo'::public.inspection_media_kind, id::text || '/question/own-thumb.webp', 'image/webp', 1000 from fixture
union all
select id, question_id, 'photo', id::text || '/question/odd.webp', 'image/webp', 1000 from fixture
union all
select id, question_id, 'photo', id::text || '/question/odd.webp.mp4', 'image/webp', 1000 from fixture;
select ok(
  not 'question/own-thumb.webp' = any(pg_temp.leftovers()), 'A registered photo stays even when its own name ends like a thumbnail'
);
select ok(
  pg_temp.leftovers() @> array['question/odd-thumbxwebp', 'question/odd-thumb.webp.mp4'],
  'Only a name that ends in -thumb.webp counts as a thumbnail'
);

select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'inspection-media';
select pg_temp.add_file((select id from fixture), 'signature/used.png', now() - interval '3 days');
select pg_temp.add_file((select id from fixture), 'signature/new.png', now() - interval '23 hours 59 minutes');
select pg_temp.add_file((select id from fixture), 'signature/old.png', now() - interval '24 hours');
select pg_temp.add_file((select id from fixture), 'signature/overdue.png', now() - interval '49 hours');
select pg_temp.add_file((select id from fixture), 'question/saved.webp', now() - interval '3 days');
select pg_temp.add_file((select id from fixture), 'question/saved-thumb.webp', now() - interval '3 days');
select pg_temp.add_file((select id from fixture), 'question/lost.webp', now() - interval '3 days');
select pg_temp.add_file((select id from fixture), 'question/lost.mp4', now() - interval '3 days');
select pg_temp.add_file(gen_random_uuid(), 'signature/no-visit.png', now() - interval '3 days');

create function pg_temp.keeps_all_but_old_signatures(p_label text) returns text language sql as $$
  select is(pg_temp.leftovers(), array['signature/old.png', 'signature/overdue.png'], p_label);
$$;
select pg_temp.set_visit((select id from fixture), 'scheduled');
select pg_temp.keeps_all_but_old_signatures('A visit back in the queue loses only its signatures unused for a day');
select pg_temp.set_visit((select id from fixture), 'inspector_assigned');
select pg_temp.keeps_all_but_old_signatures('An assigned visit loses only its signatures unused for a day');
select pg_temp.set_visit((select id from fixture), 'in_progress');
select pg_temp.keeps_all_but_old_signatures('A started visit keeps the signature of its consent and every photo and video');
select pg_temp.set_visit((select id from fixture), 'completed');
select pg_temp.keeps_all_but_old_signatures('A submitted visit keeps the signature of its consent and every photo and video');
update public.inspections set review_status = 'changes_requested', changes_requested_at = now() where id = (select id from fixture);
select pg_temp.keeps_all_but_old_signatures('A visit sent back for changes keeps the same files');
update public.inspections
set status = 'book_ready', review_status = 'approved', approved_at = now(), approved_by = 'a0000000-0000-4000-8000-000000000004'
where id = (select id from fixture);
select pg_temp.keeps_all_but_old_signatures('An approved visit keeps the same files');

select is(
  (select is_overdue from private.next_unused_inspection_file((select id::text || '/signature/new.png' from fixture))), false,
  'A signature that has just turned a day old is not overdue'
);
select is(
  (select is_overdue from private.next_unused_inspection_file((select id::text || '/signature/old.png' from fixture))), true,
  'A signature left a day longer is overdue'
);
update private.inspection_file_cleanup set is_paused = true;
select is(pg_temp.leftovers(), '{}', 'The switch stops the deletion of signatures too');
update private.inspection_file_cleanup set is_paused = false;

update public.inspections set approved_at = null, approved_by = null, changes_requested_at = null, status = 'completed', review_status = 'submitted'
where id = (select id from fixture);
select pg_temp.set_visit((select id from fixture), 'in_progress');
set local role authenticated;
set local request.jwt.claims = '{"sub": "a0000000-0000-4000-8000-000000000005", "role": "authenticated", "user_roles": ["inspector"]}';
delete from storage.objects where bucket_id = 'inspection-media' and name like '%/question/%';
reset role;
select is(
  (select count(*)::integer from storage.objects where bucket_id = 'inspection-media' and name like '%/question/saved.webp'), 1,
  'The inspector cannot delete the file of a registered photo'
);
select is(
  (select count(*)::integer from storage.objects where bucket_id = 'inspection-media' and name like '%/question/saved-thumb.webp'), 1,
  'The inspector cannot delete the thumbnail of a registered photo'
);
select is(
  (select count(*)::integer from storage.objects where bucket_id = 'inspection-media' and name like '%/question/lost%'), 0,
  'The inspector still deletes files that are not registered'
);
delete from public.inspection_media where path like '%/question/saved.webp';
set local role authenticated;
delete from storage.objects where bucket_id = 'inspection-media' and name like '%/question/%';
reset role;
select is(
  (select count(*)::integer from storage.objects where bucket_id = 'inspection-media' and name like '%/question/%'), 0,
  'A photo taken out of the visit can be deleted with its thumbnail'
);

select * from finish();
rollback;
