-- Moderation from the place card: only moderators open hidden places.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email, created_at) values
  ('91000000-0000-4000-8000-000000000091', 'mod9@example.test', now() - interval '60 days'),
  ('92000000-0000-4000-8000-000000000092', 'member9@example.test', now() - interval '60 days');
-- No region: a moderator without a region works everywhere (SPEC 3).
update public.profiles set role = 'moderator' where id = '91000000-0000-4000-8000-000000000091';

insert into public.places (id, name, category, location, status)
values ('93000000-0000-4000-8000-000000000093', 'Lugar oculto teste', 'loja_geral',
        'SRID=4326;POINT(-43.23 -19.62)', 'verified');

create function public.test_act_as(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.test_act_as(uuid) to authenticated;

set local role authenticated;
select public.test_act_as('91000000-0000-4000-8000-000000000091');
select public.set_place_status('93000000-0000-4000-8000-000000000093', 'hidden');

select is(
  public.place_detail('93000000-0000-4000-8000-000000000093') ->> 'status',
  'hidden', 'a moderator still opens a place after hiding it'
);

select public.test_act_as('92000000-0000-4000-8000-000000000092');
select is(
  public.place_detail('93000000-0000-4000-8000-000000000093'),
  null, 'members do not see hidden places'
);
select throws_ok(
  $$ select public.set_place_status('93000000-0000-4000-8000-000000000093', 'verified') $$,
  'P0001', 'not_allowed', 'members cannot change the status'
);

set local role anon;
select is(
  public.place_detail('93000000-0000-4000-8000-000000000093'),
  null, 'visitors do not see hidden places'
);

set local role authenticated;
select public.test_act_as('91000000-0000-4000-8000-000000000091');
select public.set_place_status('93000000-0000-4000-8000-000000000093', 'unverified');
select is(
  (select count(*)::int from public.moderation_log
     where target_id = '93000000-0000-4000-8000-000000000093'
       and action in ('place_hidden', 'place_unverified')),
  2, 'hiding and un-hiding are both logged'
);

select * from finish();
rollback;
