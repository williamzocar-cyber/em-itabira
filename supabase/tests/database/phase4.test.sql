-- Phase 4 database tests: photo storage rules, photo review, moderation panel RPCs.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

insert into auth.users (id, email, created_at) values
  ('11000000-0000-4000-8000-000000000011', 'uploader@example.test', now() - interval '60 days'),
  ('22000000-0000-4000-8000-000000000022', 'other@example.test', now() - interval '60 days'),
  ('33000000-0000-4000-8000-000000000033', 'moderator@example.test', now() - interval '60 days'),
  ('44000000-0000-4000-8000-000000000044', 'paris-mod@example.test', now() - interval '60 days'),
  ('55000000-0000-4000-8000-000000000055', 'trusted@example.test', now() - interval '60 days');
update public.profiles set role = 'trusted' where id = '55000000-0000-4000-8000-000000000055';

-- Admin tasks from the SQL editor (no signed-in user).
select public.admin_assign_moderator('moderator@example.test', 'Itabira');
insert into public.moderator_regions (id, name, area) values (
  '00000000-0000-4000-8000-0000000000bb', 'Belo Horizonte (test)',
  'SRID=4326;MULTIPOLYGON(((-44.0 -20.0, -43.8 -20.0, -43.8 -19.8, -44.0 -19.8, -44.0 -20.0)))'
);
select public.admin_assign_moderator('bh-mod@example.test', 'Belo Horizonte (test)');
insert into public.places (id, name, category, location, status) values
  ('00000000-0000-4000-8000-0000000000f7', 'Lugar oculto fixture', 'outro', 'SRID=4326;POINT(-43.10 -19.45)', 'hidden');
select is(
  (select role::text from public.profiles where id = '33000000-0000-4000-8000-000000000033'),
  'moderator', 'admin_assign_moderator gives the moderator role'
);

create function public.test_act_as(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.test_act_as(uuid) to authenticated;
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

select is(
  (select array_agg(id || ':' || public order by id)::text from storage.buckets where id like 'photos-%'),
  '{photos-pending:false,photos-public:true}', 'pending bucket is private, public bucket is public'
);

-- ---------------------------------------------------------------------------
-- Uploads (SPEC 7): only into your own pending folder
-- ---------------------------------------------------------------------------
set local role authenticated;
select public.test_act_as('11000000-0000-4000-8000-000000000011');

select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values (
       'photos-pending',
       '00000000-0000-4000-8000-000000000001/11000000-0000-4000-8000-000000000011/a1000000-0000-4000-8000-0000000000a1.webp') $$,
  'a member can upload into their own pending folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values (
       'photos-pending',
       '00000000-0000-4000-8000-000000000001/22000000-0000-4000-8000-000000000022/x.webp') $$,
  '42501', null, 'nobody can upload into someone else''s folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values (
       'photos-public',
       '00000000-0000-4000-8000-000000000001/11000000-0000-4000-8000-000000000011/x.webp') $$,
  '42501', null, 'members can never write to the public bucket'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values (
       'photos-pending',
       '00000000-0000-4000-8000-0000000000f7/11000000-0000-4000-8000-000000000011/x.webp') $$,
  '42501', null, 'no uploads for hidden places'
);

with inserted as (
  insert into public.photos (id, place_id, user_id, storage_path, thumb_path, width, height)
  values (
    'a1000000-0000-4000-8000-0000000000a1',
    '00000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000011',
    '00000000-0000-4000-8000-000000000001/11000000-0000-4000-8000-000000000011/a1000000-0000-4000-8000-0000000000a1.webp',
    '00000000-0000-4000-8000-000000000001/11000000-0000-4000-8000-000000000011/a1000000-0000-4000-8000-0000000000a1_thumb.webp',
    1600, 1200)
  returning id
)
insert into ids select 'photo', id from inserted;
select is((select count(*)::int from ids where name = 'photo'), 1, 'the uploader records the photo as pending');

select throws_ok(
  $$ insert into public.photos (place_id, user_id, storage_path) values (
       '00000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000011',
       '00000000-0000-4000-8000-000000000001/22000000-0000-4000-8000-000000000022/b.webp') $$,
  '42501', null, 'the photo row must point at the uploader''s own folder'
);

-- Other members and visitors cannot see pending files.
select public.test_act_as('22000000-0000-4000-8000-000000000022');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'photos-pending'),
  0, 'other members cannot list pending photos'
);
select throws_ok($$ select public.moderation_queue('photos') $$, 'P0001', 'not_allowed', 'members have no moderation panel');
select throws_ok(
  $$ select public.photo_review_info('a1000000-0000-4000-8000-0000000000a1') $$,
  'P0001', 'not_allowed', 'members cannot review photos'
);
select throws_ok(
  $$ select public.finish_photo_review('a1000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-000000000022', true) $$,
  '42501', null, 'finish_photo_review is reserved for the Edge Function (service role)'
);
reset role;
set local role anon;
select is(
  jsonb_array_length(public.place_detail('00000000-0000-4000-8000-000000000001') -> 'photos'),
  0, 'pending photos never appear on the place card'
);
reset role;

-- ---------------------------------------------------------------------------
-- Moderator in the region
-- ---------------------------------------------------------------------------
set local role authenticated;
select public.test_act_as('33000000-0000-4000-8000-000000000033');
select is(
  (public.moderation_counts() ->> 'photos')::int, 1, 'the moderator sees the pending photo in the counts'
);
select is(
  jsonb_array_length(public.moderation_queue('photos')), 1, 'and in the photos queue'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'photos-pending'),
  1, 'regional moderators can open pending files'
);
select is(
  public.photo_review_info('a1000000-0000-4000-8000-0000000000a1') ->> 'storage_path',
  '00000000-0000-4000-8000-000000000001/11000000-0000-4000-8000-000000000011/a1000000-0000-4000-8000-0000000000a1.webp',
  'photo_review_info gives the Edge Function the file paths'
);

-- The Edge Function then records the decision with the service role.
reset role;
select public.finish_photo_review('a1000000-0000-4000-8000-0000000000a1', '33000000-0000-4000-8000-000000000033', true);
set local role anon;
select is(
  jsonb_array_length(public.place_detail('00000000-0000-4000-8000-000000000001') -> 'photos'),
  1, 'an approved photo is public'
);
reset role;
select is(
  (select count(*)::int from public.moderation_log where action = 'photo_approved'),
  1, 'the decision is in the moderation log'
);

-- At most 10 approved photos per place.
insert into public.photos (place_id, user_id, storage_path, status)
select '00000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000011', 'x/' || g || '.webp', 'approved'
from generate_series(1, 9) g;
insert into public.photos (id, place_id, user_id, storage_path) values (
  'a2000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000001',
  '11000000-0000-4000-8000-000000000011', 'x/11.webp');
select throws_ok(
  $$ select public.finish_photo_review('a2000000-0000-4000-8000-0000000000a2', '33000000-0000-4000-8000-000000000033', true) $$,
  'P0001', 'too_many_photos', 'an 11th photo cannot be approved'
);

-- Photo order (moderator). The 10 approved photos: a1 is last (position 1, the
-- 9 others were inserted with position 0). Moving it one step earlier -> 9th of 10.
set local role authenticated;
select public.test_act_as('33000000-0000-4000-8000-000000000033');
select public.move_photo('a1000000-0000-4000-8000-0000000000a1', -1);
select is(
  (public.place_detail('00000000-0000-4000-8000-000000000001') -> 'photos' -> 8 ->> 'id'),
  'a1000000-0000-4000-8000-0000000000a1', 'moderators can move a photo earlier in the gallery'
);
select public.test_act_as('22000000-0000-4000-8000-000000000022');
select throws_ok(
  $$ select public.move_photo('a1000000-0000-4000-8000-0000000000a1', -1) $$,
  'P0001', 'not_allowed', 'members cannot reorder photos'
);
reset role;

-- Place statuses, reports, revert, mute
set local role authenticated;
select public.test_act_as('33000000-0000-4000-8000-000000000033');
select public.set_place_status('00000000-0000-4000-8000-000000000005', 'verified', 'Visitado no local');
select is(
  (select status::text from public.places where id = '00000000-0000-4000-8000-000000000005'),
  'verified', 'a moderator can verify a place directly (SPEC 6.2)'
);

select public.test_act_as('44000000-0000-4000-8000-000000000044');
select throws_ok(
  $$ select public.set_place_status('00000000-0000-4000-8000-000000000005', 'hidden') $$,
  'P0001', 'not_allowed', 'moderators cannot act outside their region'
);
select is(jsonb_array_length(public.moderation_queue('unverified')), 0, 'and do not see other regions'' queues');

select public.test_act_as('22000000-0000-4000-8000-000000000022');
select public.report_place('00000000-0000-4000-8000-000000000002', 'wrong_info', 'Horaires faux');
select public.test_act_as('33000000-0000-4000-8000-000000000033');
select public.resolve_report(
  (select (item ->> 'id')::uuid from jsonb_array_elements(public.moderation_queue('reports')) item limit 1), true);
reset role;
select is(
  (select status::text from public.reports where place_id = '00000000-0000-4000-8000-000000000002'),
  'approved', 'a moderator resolves reports'
);

set local role authenticated;
select public.test_act_as('55000000-0000-4000-8000-000000000055');
select public.edit_place('00000000-0000-4000-8000-000000000002', '{"name":"Nom vandalisé"}');
select public.test_act_as('33000000-0000-4000-8000-000000000033');
select public.revert_revision((
  select (item ->> 'id')::uuid from jsonb_array_elements(public.moderation_queue('suggestions')) item
  where item ->> 'kind' = 'revision' and item ->> 'place_id' = '00000000-0000-4000-8000-000000000002' limit 1
));
select is(
  (select name from public.places where id = '00000000-0000-4000-8000-000000000002'),
  'ALMEIDA SUPERMERCADOS', 'one click reverts a trusted edit'
);

select public.mute_user('22000000-0000-4000-8000-000000000022', 7);
select public.test_act_as('22000000-0000-4000-8000-000000000022');
select throws_ok(
  $$ select public.create_place('{"name":"Durante a pausa","category":"outro","lng":-43.23,"lat":-19.62,"not_private_home":true}') $$,
  'P0001', 'muted', 'a muted member cannot contribute'
);

reset role;
select public.recompute_trust_levels();
select is(
  (select accepted_contributions from public.profiles where id = '11000000-0000-4000-8000-000000000011'),
  10, 'approved photos count as accepted contributions'
);

select * from finish();
rollback;
