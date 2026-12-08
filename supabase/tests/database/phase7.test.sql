-- Phase 7 database tests: moderators without a region, admin RPCs, city pages.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email, created_at) values
  ('71000000-0000-4000-8000-000000000071', 'admin7@example.test', now() - interval '60 days'),
  ('72000000-0000-4000-8000-000000000072', 'member7@example.test', now() - interval '60 days'),
  ('73000000-0000-4000-8000-000000000073', 'Global.Mod7@example.test', now() - interval '60 days'),
  ('74000000-0000-4000-8000-000000000074', 'paris7@example.test', now() - interval '60 days');
update public.profiles set role = 'admin' where id = '71000000-0000-4000-8000-000000000071';

create function public.test_act_as(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.test_act_as(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin RPCs
-- ---------------------------------------------------------------------------
set local role authenticated;
select public.test_act_as('72000000-0000-4000-8000-000000000072');
select throws_ok(
  $$ select public.admin_set_moderator('member7@example.test', true) $$,
  'P0001', 'not_allowed', 'members cannot make moderators'
);
select throws_ok(
  $$ select public.admin_list_moderators() $$,
  'P0001', 'not_allowed', 'members cannot list moderators'
);

select public.test_act_as('71000000-0000-4000-8000-000000000071');
select public.admin_set_moderator('  global.mod7@EXAMPLE.test ', true);
select is(
  (select role::text from public.profiles where id = '73000000-0000-4000-8000-000000000073'),
  'moderator', 'an admin makes a moderator by email (case and spaces ignored)'
);
select throws_ok(
  $$ select public.admin_set_moderator('nobody@example.test', true) $$,
  'P0001', 'not_found', 'unknown email'
);
select throws_ok(
  $$ select public.admin_set_moderator('admin7@example.test', false) $$,
  'P0001', 'is_admin', 'admins cannot be demoted from the screen'
);
select ok(
  public.admin_list_moderators() @> '[{"email": "Global.Mod7@example.test", "role": "moderator", "regions": []}]',
  'the list shows the new moderator, without region'
);
select is(
  (select count(*)::int from public.moderation_log where action = 'moderator_added'
     and target_id = '73000000-0000-4000-8000-000000000073'),
  1, 'the change is in the moderation log'
);

-- ---------------------------------------------------------------------------
-- A moderator without a region moderates everywhere
-- ---------------------------------------------------------------------------
select public.test_act_as('73000000-0000-4000-8000-000000000073');
select ok(
  jsonb_array_length(public.moderation_queue('unverified')) > 0,
  'a moderator without a region sees the queues'
);
select lives_ok(
  $$ select public.set_place_status('00000000-0000-4000-8000-000000000005', 'verified') $$,
  'and can act on any place'
);

-- A moderator limited to another region still cannot.
reset role;
select set_config('request.jwt.claims', '', true); -- back to the SQL editor (no user)
insert into public.moderator_regions (id, name, area) values (
  '00000000-0000-4000-8000-0000000000cc', 'Belo Horizonte (test 7)',
  'SRID=4326;MULTIPOLYGON(((-44.0 -20.0, -43.8 -20.0, -43.8 -19.8, -44.0 -19.8, -44.0 -20.0)))'
);
select public.admin_assign_moderator('bh7@example.test', 'Belo Horizonte (test 7)');
set local role authenticated;
select public.test_act_as('74000000-0000-4000-8000-000000000074');
select throws_ok(
  $$ select public.set_place_status('00000000-0000-4000-8000-000000000005', 'hidden') $$,
  'P0001', 'not_allowed', 'a moderator limited to a region stays limited'
);

-- Removing the role also removes region links.
select public.test_act_as('71000000-0000-4000-8000-000000000071');
select public.admin_set_moderator('bh7@example.test', false);
reset role;
select is(
  (select role::text || ':' || (select count(*) from public.moderator_regions_users
     where user_id = '74000000-0000-4000-8000-000000000074')
   from public.profiles where id = '74000000-0000-4000-8000-000000000074'),
  'member:0', 'a removed moderator is a member again, with no region'
);

-- ---------------------------------------------------------------------------
-- City pages (anonymous visitors)
-- ---------------------------------------------------------------------------
update public.places set status = 'hidden' where id = '00000000-0000-4000-8000-000000000007';
set local role anon;
select ok(
  exists (select 1 from public.city_pages() where city = 'Itabira' and place_count > 0),
  'Itabira has a city page'
);
select is(
  (select count(*)::int from public.city_places('itabira ')
     where id = '00000000-0000-4000-8000-000000000007'),
  0, 'hidden places are not listed on city pages'
);
select ok(
  (select count(*) from public.city_places('ITABIRA')) > 5,
  'city names match regardless of case'
);
reset role;

select * from finish();
rollback;
