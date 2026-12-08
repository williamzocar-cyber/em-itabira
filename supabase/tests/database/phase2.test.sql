-- Phase 2 database tests: adding places, limits, links, duplicates, search.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- A fresh account (< 24 h) and an older trusted account.
insert into auth.users (id, email, created_at) values
  ('22222222-2222-4222-8222-222222222222', 'new@example.test', now()),
  ('33333333-3333-4333-8333-333333333333', 'trusted@example.test', now() - interval '90 days');
update public.profiles set role = 'trusted' where id = '33333333-3333-4333-8333-333333333333';

select ok(public.contains_link('see https://spam.example'), 'detects http links');
select ok(public.contains_link('visit www.spam'), 'detects www.');
select ok(public.contains_link('buy at cheap-stuff.com now'), 'detects bare domains');
select ok(not public.contains_link('Entrada pela lateral, pergunte no balcão.'), 'normal text is allowed');

-- ---------------------------------------------------------------------------
-- Anonymous visitors cannot add
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select throws_ok(
  $$ select public.create_place('{"name":"X","category":"outro","lng":-43.23,"lat":-19.62,"not_private_home":true}') $$,
  '42501', null, 'anon cannot call create_place'
);
select is(
  (select count(*)::int from public.search_places('pratique')),
  2, 'search is accent-insensitive and skips hidden/closed places'
);
select is(
  (select name from public.nearby_duplicates(-19.6520922, -43.2156653, 'academia') limit 1),
  'Academia Pratique Fitness', 'nearby_duplicates finds the same category within 50 m'
);
select is(
  (select count(*)::int from public.nearby_duplicates(-19.6520922, -43.2156653, 'restaurante')),
  0, 'nearby_duplicates ignores other categories'
);
reset role;

-- A valid-looking token for an account that does not exist any more.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "99999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);
select throws_ok(
  $$ select public.create_place('{"name":"Fantasma","category":"outro","lng":-43.23,"lat":-19.62,"not_private_home":true}') $$,
  'P0001', 'not_authenticated', 'a token without an account is treated as signed out'
);
reset role;

-- ---------------------------------------------------------------------------
-- New member
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);

select throws_ok(
  $$ select public.create_place('{"name":"Sem confirmação","category":"outro","lng":-43.23,"lat":-19.62}') $$,
  'P0001', 'private_home_not_confirmed', 'the "not a private home" box is required'
);
select throws_ok(
  $$ select public.create_place('{"name":"Promo www.spam","category":"outro","lng":-43.23,"lat":-19.62,"not_private_home":true}') $$,
  'P0001', 'contains_link', 'links are rejected'
);

create temporary table created_ids (id uuid) on commit drop;
grant all on created_ids to authenticated;
insert into created_ids select public.create_place(
  '{"name":"Loja teste 1","category":"loja_geral","lng":-43.25,"lat":-19.62,"not_private_home":true,
    "hours_type":"custom",
    "hours":[{"weekday":0,"opens":"09:00","closes":"18:00"},{"weekday":4,"opens":"20:00","closes":"02:00"}],
    "directions":{"pt-BR":"Segundo andar","tr":null}}'
);

select is(
  (select status::text from public.places where id = (select id from created_ids)),
  'unverified', 'a new place starts unverified'
);
select is(
  (select count(*)::int from public.place_hours where place_id = (select id from created_ids)),
  2, 'opening hours are saved'
);
select is(
  (select directions from public.places where id = (select id from created_ids)),
  '{"pt-BR": "Segundo andar"}'::jsonb, 'empty translations are dropped'
);
select is(
  (select confirm_count from public.places where id = (select id from created_ids)),
  0, 'a member''s own place does not count as a confirmation'
);
select is(
  (select count(*)::int from public.places_in_bbox(-43.5, -19.71, -43.2, -19.5) where id = (select id from created_ids)),
  1, 'the new place is visible on the map at once'
);

select public.create_place('{"name":"Loja teste 2","category":"outro","lng":-43.25,"lat":-19.62,"not_private_home":true}');
select public.create_place('{"name":"Loja teste 3","category":"outro","lng":-43.25,"lat":-19.62,"not_private_home":true}');
select throws_ok(
  $$ select public.create_place('{"name":"Loja teste 4","category":"outro","lng":-43.25,"lat":-19.62,"not_private_home":true}') $$,
  'P0001', 'rate_limited', 'accounts younger than 24 h can add at most 3 places a day'
);

-- ---------------------------------------------------------------------------
-- Trusted member
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "33333333-3333-4333-8333-333333333333", "role": "authenticated"}', true);

-- Call create_place once (not inside a WHERE clause, which would run it per row).
delete from created_ids;
insert into created_ids select public.create_place(
  '{"name":"Adição de confiança","category":"padaria","lng":-43.24,"lat":-19.63,"not_private_home":true}'
);
select is(
  (select confirm_count from public.places where id = (select id from created_ids)),
  1, 'a trusted member''s addition counts as one confirmation'
);

reset role;
select is(
  (select count(*)::int from public.place_revisions r join public.places p on p.id = r.place_id
   where p.name = 'Adição de confiança' and r.source = 'create'),
  1, 'each new place gets a "create" revision'
);

select * from finish();
rollback;
