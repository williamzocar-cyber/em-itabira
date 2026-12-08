-- Phase 8 database tests: admin bulk import (CSV / OpenStreetMap), place source.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email, created_at) values
  ('81000000-0000-4000-8000-000000000081', 'admin8@example.test', now() - interval '60 days'),
  ('82000000-0000-4000-8000-000000000082', 'member8@example.test', now() - interval '60 days');
update public.profiles set role = 'admin' where id = '81000000-0000-4000-8000-000000000081';

create function public.test_act_as(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.test_act_as(uuid) to authenticated;

-- Far from the seed places so nothing counts as a duplicate of them.
create temporary table import_rows as select $json$[
  {"name": "Restaurante teste A", "category": "restaurante", "lat": "-19.4001", "lng": "-43.0501", "city": "Testville", "osm_ref": "node/9000001"},
  {"name": "Restaurante teste A bis", "category": "restaurante", "lat": "-19.4002", "lng": "-43.0502", "osm_ref": "way/9000002"},
  {"name": "Loja teste B", "category": "loja_geral", "lat": "-19.4100", "lng": "-43.0400", "faixa_preco": "$$", "country_code": "br"},
  {"name": "X", "category": "restaurante", "lat": "-19.42", "lng": "-43.03"},
  {"name": "Lugar teste C", "category": "church", "lat": "-19.43", "lng": "-43.02"},
  {"name": "Lugar teste D", "category": "restaurante", "lat": "abc", "lng": "-43.01"},
  {"name": "Lugar teste E www.spam.com", "category": "restaurante", "lat": "-19.45", "lng": "-43.00"},
  {"name": "Lugar teste F", "category": "restaurante", "lat": "-19.46", "lng": "-42.99", "faixa_preco": "$$$$"},
  {"name": "Lugar teste G", "category": "restaurante", "lat": "-19.47", "lng": "-42.98", "osm_ref": "node/abc"}
]$json$::jsonb as rows;
grant select on import_rows to authenticated;

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Only admins
-- ---------------------------------------------------------------------------
select public.test_act_as('82000000-0000-4000-8000-000000000082');
select throws_ok(
  $$ select public.admin_import_places((select rows from import_rows), true) $$,
  'P0001', 'not_allowed', 'members cannot import'
);
select throws_ok(
  $$ insert into public.places (name, category, location, created_by, source, osm_ref)
     values ('Fake import', 'restaurante', 'SRID=4326;POINT(-43.05 -19.40)', '82000000-0000-4000-8000-000000000082', 'osm', 'node/1') $$,
  '42501', null, 'members cannot add places marked as imported'
);

-- ---------------------------------------------------------------------------
-- Dry run: results for every row, nothing saved
-- ---------------------------------------------------------------------------
select public.test_act_as('81000000-0000-4000-8000-000000000081');
create temporary table dry as
  select public.admin_import_places((select rows from import_rows), true) as r;

select is(
  (select jsonb_agg(x ->> 'outcome' order by (x ->> 'row')::int) from dry, jsonb_array_elements(dry.r) x),
  '["added", "duplicate", "added", "invalid", "invalid", "invalid", "invalid", "invalid", "invalid"]'::jsonb,
  'dry run gives one outcome per row, including duplicates inside the file'
);
select is(
  (select jsonb_agg(x ->> 'reason' order by (x ->> 'row')::int) from dry, jsonb_array_elements(dry.r) x
     where x ->> 'outcome' = 'invalid'),
  '["invalid_name", "invalid_category", "invalid_location", "contains_link", "invalid_value", "invalid_osm_ref"]'::jsonb,
  'invalid rows say why'
);
select is(
  (select x ->> 'match' from dry, jsonb_array_elements(dry.r) x where x ->> 'row' = '2'),
  'Restaurante teste A', 'a duplicate names the place it matches'
);
select is(
  (select count(*)::int from public.places where name like 'Restaurante teste%' or name like 'Loja teste%'),
  0, 'a dry run saves nothing'
);

-- ---------------------------------------------------------------------------
-- Real run
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from jsonb_array_elements(
     public.admin_import_places((select rows from import_rows), false)) x
   where x ->> 'outcome' = 'added'),
  2, 'a real run adds the valid rows'
);
select is(
  (select row(source, osm_ref, status::text, created_by, city, confirm_count)::text
     from public.places where name = 'Restaurante teste A'),
  row('osm', 'node/9000001', 'unverified', null::uuid, 'Testville', 0)::text,
  'an OSM row is unverified, keeps its reference and has no human author'
);
select is(
  (select row(source, osm_ref, faixa_preco, country_code)::text from public.places where name = 'Loja teste B'),
  row('csv', null::text, '$$', 'BR')::text,
  'a CSV row without osm_ref is marked csv'
);
select is(
  (select r.source from public.place_revisions r join public.places p on p.id = r.place_id
     where p.name = 'Restaurante teste A'),
  'import', 'the history says the place was imported'
);
select is(
  (select count(*)::int from public.moderation_log l join public.places p on p.id = l.target_id
     where l.action = 'place_imported' and p.name in ('Restaurante teste A', 'Loja teste B')
       and l.moderator_id = '81000000-0000-4000-8000-000000000081'),
  2, 'each imported place is in the moderation log'
);

select is(
  (select jsonb_agg(x ->> 'outcome' order by (x ->> 'row')::int) from jsonb_array_elements(
     public.admin_import_places((select jsonb_path_query_array(rows, '$[0 to 2]') from import_rows), true)) x),
  '["exists", "duplicate", "duplicate"]'::jsonb,
  'importing the same file again adds nothing'
);

-- The OSM reference is checked even after a moderator hides the place.
reset role;
update public.places set status = 'hidden' where osm_ref = 'node/9000001';
set local role authenticated;
select public.test_act_as('81000000-0000-4000-8000-000000000081');
select is(
  (select x ->> 'outcome' from jsonb_array_elements(
     public.admin_import_places('[{"name": "Restaurante teste A", "category": "restaurante", "lat": "-19.4001", "lng": "-43.0501", "osm_ref": "node/9000001"}]', true)) x),
  'exists', 'a hidden OSM place is not imported again'
);

select throws_ok(
  $$ select public.admin_import_places((select jsonb_agg('{"name": "Zz", "category": "restaurante", "lat": "1", "lng": "1"}'::jsonb)
       from generate_series(1, 501)), true) $$,
  'P0001', 'too_many_rows', 'at most 500 rows per call'
);
select throws_ok(
  $$ select public.admin_import_places('{"name": "x"}'::jsonb, true) $$,
  'P0001', 'invalid_rows', 'rows must be an array'
);

-- ---------------------------------------------------------------------------
-- The card gets the source (ODbL attribution)
-- ---------------------------------------------------------------------------
select is(
  (select public.place_detail(id) ->> 'source' from public.places where name = 'Loja teste B'),
  'csv', 'place_detail returns the source'
);
reset role;
update public.places set status = 'unverified' where osm_ref = 'node/9000001';
select is(
  (select public.place_detail(id) ->> 'osm_ref' from public.places where osm_ref = 'node/9000001'),
  'node/9000001', 'place_detail returns the OSM reference'
);

select * from finish();
rollback;
