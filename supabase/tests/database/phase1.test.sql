-- Phase 1 database tests: RLS and read RPCs. Run with `pnpm supabase test db`.
-- Relies on supabase/seed.sql (108 real places in Itabira, all unverified).
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0,
  'RLS is enabled on every public table'
);

select has_index('public', 'places', 'places_location_idx', 'places.location has a GIST index');

select is(public.slugify('Academia Pratique Fitness – Ipoema Çağ'), 'academia-pratique-fitness-ipoema-cag', 'slugify strips accents and punctuation');

-- Test fixtures created as superuser.
-- The seed has no opening hours, so the hours fixture lives outside the
-- municipality box (lon -43.10) to keep the bbox counts below at 108.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'member@example.test');

insert into public.places (id, name, category, location, hours_type, status) values
  ('00000000-0000-4000-8000-0000000000f1', 'Restaurante fixture', 'restaurante', 'SRID=4326;POINT(-43.10 -19.45)', 'custom', 'unverified'),
  ('00000000-0000-4000-8000-0000000000f2', 'Sempre aberto fixture', 'loja_geral', 'SRID=4326;POINT(-43.10 -19.46)', 'always', 'unverified'),
  ('00000000-0000-4000-8000-0000000000f3', 'Antigo fixture', 'padaria', 'SRID=4326;POINT(-43.10 -19.47)', 'unknown', 'unverified');
update public.places set created_at = now() - interval '400 days'
  where id = '00000000-0000-4000-8000-0000000000f3';

-- Fixture hours: Mon–Thu 11–23, Fri–Sat 11–01, Sun closed.
insert into public.place_hours (place_id, weekday, opens, closes)
select '00000000-0000-4000-8000-0000000000f1', d, '11:00', '23:00' from generate_series(0, 3) d
union all
select '00000000-0000-4000-8000-0000000000f1', d, '11:00', '01:00' from generate_series(4, 5) d;

insert into public.photos (place_id, storage_path, status) values
  ('00000000-0000-4000-8000-000000000001', 'public/demo/approved.webp', 'approved'),
  ('00000000-0000-4000-8000-000000000001', 'pending/demo/pending.webp', 'pending');

select is(
  (select role::text from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  'member',
  'a profile with role member is created for each new auth user'
);

-- ---------------------------------------------------------------------------
-- Opening hours logic (America/Sao_Paulo, UTC-3). Fixture f1: Mon–Thu 11–23,
-- Fri–Sat 11–01, Sun closed. 2026-12-05 is a Saturday.
-- ---------------------------------------------------------------------------
select is(public.place_is_open(p, '2026-12-05 00:30 America/Sao_Paulo'), true, 'open at 00:30 Sat thanks to Friday overnight range')
  from public.places p where id = '00000000-0000-4000-8000-0000000000f1';
select is(public.place_is_open(p, '2026-12-06 00:30 America/Sao_Paulo'), true, 'open at 00:30 Sun thanks to Saturday overnight range')
  from public.places p where id = '00000000-0000-4000-8000-0000000000f1';
select is(public.place_is_open(p, '2026-12-06 12:00 America/Sao_Paulo'), false, 'closed on Sunday noon')
  from public.places p where id = '00000000-0000-4000-8000-0000000000f1';
select is(public.place_is_open(p, '2026-12-07 23:30 America/Sao_Paulo'), false, 'closed Monday after 23:00')
  from public.places p where id = '00000000-0000-4000-8000-0000000000f1';
select is(public.place_is_open(p, '2026-12-07 11:00 America/Sao_Paulo'), true, 'open exactly at opening time')
  from public.places p where id = '00000000-0000-4000-8000-0000000000f1';
select is(public.place_is_open(p), true, 'always-open place is always open')
  from public.places p where id = '00000000-0000-4000-8000-0000000000f2';
select is(public.place_is_open(p), null, 'unknown hours give null')
  from public.places p where id = '00000000-0000-4000-8000-000000000001';
select is(public.place_is_stale(p), true, 'place created 400 days ago is stale')
  from public.places p where id = '00000000-0000-4000-8000-0000000000f3';

-- ---------------------------------------------------------------------------
-- Anonymous visitor
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

select is((select count(*)::int from public.places), 111, 'anon sees every place (108 seed + 3 fixtures)');

select is(
  (select count(*)::int from public.places_in_bbox(-43.5, -19.71, -43.2, -19.5)),
  108, 'municipality bbox returns the 108 seed places'
);
select is(
  (select count(*)::int from public.places_in_bbox(-43.5, -19.71, -43.2, -19.5, null, '{"include_closed": true}')),
  108, 'include_closed changes nothing: the seed has no closed place'
);
select is(
  (select count(*)::int from public.places_in_bbox(-43.5, -19.71, -43.2, -19.5, null, '{"verified_only": true}')),
  0, 'verified_only filter: the seed is all unverified'
);
select is(
  (select count(*)::int from public.places_in_bbox(-43.5, -19.71, -43.2, -19.5, array['academia']::public.place_category[])),
  2, 'category filter: academia'
);
select is(
  (select count(*)::int from public.places_in_bbox(-43.5, -19.71, -43.2, -19.5, array['restaurante']::public.place_category[])),
  11, 'category filter: restaurante'
);
select is(
  (select count(*)::int from public.places_in_bbox(-43.22, -19.66, -43.21, -19.65)),
  2, 'a small bbox around seed place 001 returns 2 places'
);

select is(
  (select id from public.nearby_places(-19.6520922, -43.2156653, 500) limit 1),
  '00000000-0000-4000-8000-000000000001'::uuid,
  'nearby_places is sorted by distance'
);

select is(
  (select name from public.place_detail('00000000-0000-4000-8000-000000000001') ->> 'name'),
  'Academia Pratique Fitness',
  'place_detail returns the seed place'
);
select is(
  (select (public.place_detail('00000000-0000-4000-8000-000000000001') ? 'wudu')),
  false,
  'place_detail no longer exposes wudu'
);
select is(
  jsonb_array_length(public.place_detail('00000000-0000-4000-8000-000000000001') -> 'photos'),
  1, 'place_detail returns approved photos only'
);

select throws_ok(
  $$ insert into public.places (name, category, location) values ('Spam', 'outro', 'SRID=4326;POINT(-43.23 -19.62)') $$,
  '42501', null, 'anon cannot add a place'
);

-- ---------------------------------------------------------------------------
-- Signed-in member
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);

select throws_ok(
  $$ update public.profiles set role = 'admin' where id = '11111111-1111-4111-8111-111111111111' $$,
  '42501', null, 'a member cannot change their own role'
);

update public.places set name = 'Changed by member' where id = '00000000-0000-4000-8000-000000000001';
select is(
  (select name from public.places where id = '00000000-0000-4000-8000-000000000001'),
  'Academia Pratique Fitness',
  'a member cannot edit a place directly'
);

select throws_ok(
  $$ insert into public.places (name, category, location, created_by, status)
     values ('Fake verified', 'outro', 'SRID=4326;POINT(-43.23 -19.62)', '11111111-1111-4111-8111-111111111111', 'verified') $$,
  '42501', null, 'a member cannot insert an already verified place'
);

select * from finish();
rollback;
