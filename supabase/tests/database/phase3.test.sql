-- Phase 3 database tests: confirmations and statuses (SPEC 6), ratings, edits,
-- reports, trust levels, daily jobs, GDPR export and account deletion.
-- Everything runs in one transaction, so now() is the same for every statement.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

-- Accounts older than 24 h (so daily "new account" limits do not interfere).
insert into auth.users (id, email, created_at) values
  ('a0000000-0000-4000-8000-00000000000a', 'creator@example.test', now() - interval '60 days'),
  ('b0000000-0000-4000-8000-00000000000b', 'b@example.test', now() - interval '60 days'),
  ('c0000000-0000-4000-8000-00000000000c', 'c@example.test', now() - interval '60 days'),
  ('d0000000-0000-4000-8000-00000000000d', 'd@example.test', now() - interval '60 days'),
  ('e0000000-0000-4000-8000-00000000000e', 'prolific@example.test', now() - interval '60 days'),
  ('f1000000-0000-4000-8000-0000000000f1', 'trusted1@example.test', now() - interval '60 days'),
  ('f2000000-0000-4000-8000-0000000000f2', 'trusted2@example.test', now() - interval '60 days');
update public.profiles set role = 'trusted'
where id in ('f1000000-0000-4000-8000-0000000000f1', 'f2000000-0000-4000-8000-0000000000f2');

-- Test helper (removed by the final rollback): act as a signed-in user.
create function public.test_act_as(user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.test_act_as(uuid) to authenticated;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

set local role authenticated;

-- ---------------------------------------------------------------------------
-- 6.2 Three confirmations -> verified. Place 05 starts unverified with 0 confirmations.
-- ---------------------------------------------------------------------------
select public.test_act_as('b0000000-0000-4000-8000-00000000000b');
select is(
  (public.confirm_place('00000000-0000-4000-8000-000000000005', true)) ->> 'status',
  'unverified', '1 confirmation: still unverified'
);
select throws_ok(
  $$ select public.confirm_place('00000000-0000-4000-8000-000000000005', true) $$,
  'P0001', 'already_confirmed', 'the same user can confirm a place once per 30 days'
);
select public.test_act_as('c0000000-0000-4000-8000-00000000000c');
select is(
  (public.confirm_place('00000000-0000-4000-8000-000000000005', true)) ->> 'status',
  'unverified', '2 confirmations: still unverified'
);
select public.test_act_as('d0000000-0000-4000-8000-00000000000d');
select is(
  (public.confirm_place('00000000-0000-4000-8000-000000000005', true)) ->> 'status',
  'verified', 'the 3rd confirmation verifies the place'
);
select ok(
  (select last_confirmed_at = now() from public.places where id = '00000000-0000-4000-8000-000000000005'),
  'last_confirmed_at is updated'
);
select is(
  (select is_still_valid from public.my_confirmation('00000000-0000-4000-8000-000000000005')),
  true, 'my_confirmation returns the recent vote'
);

-- The creator cannot confirm their own place, but may report it closed.
select public.test_act_as('a0000000-0000-4000-8000-00000000000a');
insert into ids select 'own', public.create_place(
  '{"name":"Loja do criador","category":"loja_geral","lng":-43.23,"lat":-19.62,"not_private_home":true}'
);
select throws_ok(
  $$ select public.confirm_place((select id from ids where name = 'own'), true) $$,
  'P0001', 'own_place', 'the creator cannot confirm their own place'
);
select lives_ok(
  $$ select public.confirm_place((select id from ids where name = 'own'), false) $$,
  'the creator can say their place is no longer valid'
);

-- ---------------------------------------------------------------------------
-- 6.3 Two "no longer valid" in 60 days -> maybe_closed; two confirmations -> verified.
-- Place 03 starts unverified.
-- ---------------------------------------------------------------------------
select public.test_act_as('b0000000-0000-4000-8000-00000000000b');
select is(
  (public.confirm_place('00000000-0000-4000-8000-000000000003', false)) ->> 'status',
  'unverified', 'one negative vote is not enough'
);
select public.test_act_as('c0000000-0000-4000-8000-00000000000c');
select is(
  (public.confirm_place('00000000-0000-4000-8000-000000000003', false)) ->> 'status',
  'maybe_closed', 'two different users -> maybe_closed'
);
select public.test_act_as('d0000000-0000-4000-8000-00000000000d');
select is(
  (public.confirm_place('00000000-0000-4000-8000-000000000003', true)) ->> 'status',
  'maybe_closed', 'one confirmation afterwards is not enough'
);
select public.test_act_as('f1000000-0000-4000-8000-0000000000f1');
select is(
  (public.confirm_place('00000000-0000-4000-8000-000000000003', true)) ->> 'status',
  'verified', 'two confirmations after maybe_closed -> verified again'
);

-- A "permanently closed" report -> maybe_closed (place 05 was verified above).
select public.test_act_as('a0000000-0000-4000-8000-00000000000a');
select lives_ok(
  $$ select public.report_place('00000000-0000-4000-8000-000000000005', 'closed_permanently', 'Loja fechada') $$,
  'members can report a place'
);
reset role;
select is(
  (select status::text from public.places where id = '00000000-0000-4000-8000-000000000005'),
  'maybe_closed', 'a closed_permanently report -> maybe_closed'
);
set local role authenticated;
select public.test_act_as('a0000000-0000-4000-8000-00000000000a');
select throws_ok(
  $$ select public.report_place('00000000-0000-4000-8000-000000000005', 'closed_permanently') $$,
  'P0001', 'already_reported', 'no duplicate open report for the same reason'
);
select throws_ok(
  $$ select public.report_place('00000000-0000-4000-8000-000000000005', 'spam', 'see www.spam.com') $$,
  'P0001', 'contains_link', 'no links in report details'
);

-- ---------------------------------------------------------------------------
-- Ratings: cached averages
-- ---------------------------------------------------------------------------
select public.test_act_as('b0000000-0000-4000-8000-00000000000b');
insert into public.ratings (place_id, user_id, cleanliness, accessibility, safety)
values ('00000000-0000-4000-8000-000000000010', 'b0000000-0000-4000-8000-00000000000b', 5, 4, 3);
select public.test_act_as('c0000000-0000-4000-8000-00000000000c');
insert into public.ratings (place_id, user_id, cleanliness, accessibility, safety)
values ('00000000-0000-4000-8000-000000000010', 'c0000000-0000-4000-8000-00000000000c', 3, 4, 5);
select is(
  (select array[avg_cleanliness, avg_accessibility, avg_safety]::text
   from public.places where id = '00000000-0000-4000-8000-000000000010'),
  '{4.0,4.0,4.0}', 'averages are recomputed'
);
update public.ratings set cleanliness = 5
where place_id = '00000000-0000-4000-8000-000000000010' and user_id = 'c0000000-0000-4000-8000-00000000000c';
select is(
  (select avg_cleanliness::text || '/' || rating_count from public.places where id = '00000000-0000-4000-8000-000000000010'),
  '5.0/2', 'changing a rating updates the average, not the count'
);
select public.test_act_as('b0000000-0000-4000-8000-00000000000b');
select throws_ok(
  $$ insert into public.ratings (place_id, user_id, cleanliness, accessibility, safety)
     values ('00000000-0000-4000-8000-000000000010', 'b0000000-0000-4000-8000-00000000000b', 5, 5, 5) $$,
  '23505', null, 'one rating per user and place (update it instead)'
);

-- ---------------------------------------------------------------------------
-- 6.5 Edits: members suggest, trusted members edit directly. Place 08.
-- ---------------------------------------------------------------------------
select public.test_act_as('b0000000-0000-4000-8000-00000000000b');
select is(
  public.edit_place('00000000-0000-4000-8000-000000000008', '{"notes":"Nova observação","bogus":1}'),
  'suggested', 'a member''s edit becomes a suggestion'
);
select is(
  (select changes from public.edit_suggestions where user_id = 'b0000000-0000-4000-8000-00000000000b'),
  '{"notes": "Nova observação"}'::jsonb, 'unknown fields are dropped from suggestions'
);
select throws_ok(
  $$ select public.review_suggestion(
       (select id from public.edit_suggestions where user_id = 'b0000000-0000-4000-8000-00000000000b'), true) $$,
  'P0001', 'not_allowed', 'authors and members cannot approve suggestions'
);

-- Reviewers cannot read edit_suggestions directly (RLS): keep the id aside.
reset role;
insert into ids select 'suggestion', id from public.edit_suggestions
where user_id = 'b0000000-0000-4000-8000-00000000000b';
set local role authenticated;

select public.test_act_as('f1000000-0000-4000-8000-0000000000f1');
select is(
  public.edit_place('00000000-0000-4000-8000-000000000008', '{"name":"Bob''s – novo nome"}'),
  'applied', 'a trusted member''s edit is applied directly'
);
reset role;
select is(
  (select r.after ->> 'name' || ' | ' || (r.before ->> 'name')
   from public.place_revisions r
   where r.place_id = '00000000-0000-4000-8000-000000000008' and r.source = 'trusted_edit'),
  'Bob''s – novo nome | Bob''s',
  'the previous state is kept in place_revisions'
);
set local role authenticated;

-- Two trusted members who confirmed the place approve the suggestion.
select public.confirm_place('00000000-0000-4000-8000-000000000008', true);
select is(
  (select count(*)::int from public.pending_suggestions('00000000-0000-4000-8000-000000000008')),
  1, 'eligible reviewers see pending suggestions'
);
select is(
  public.review_suggestion((select id from ids where name = 'suggestion'), true),
  'pending', 'one approval is not enough'
);
select public.test_act_as('f2000000-0000-4000-8000-0000000000f2');
select public.confirm_place('00000000-0000-4000-8000-000000000008', true);
select is(
  public.review_suggestion((select id from ids where name = 'suggestion'), true),
  'approved', 'two trusted approvals apply the suggestion'
);
reset role;
select is(
  (select notes from public.places where id = '00000000-0000-4000-8000-000000000008'),
  'Nova observação', 'the suggested change is now live'
);

-- ---------------------------------------------------------------------------
-- Trust levels and daily jobs
-- ---------------------------------------------------------------------------
insert into public.places (name, category, location, status, created_by)
select 'Lugar verificado ' || g, 'outro', 'SRID=4326;POINT(-43.23 -19.62)', 'verified', 'e0000000-0000-4000-8000-00000000000e'
from generate_series(1, 10) g;
select public.recompute_trust_levels();
select is(
  (select role::text || '/' || accepted_contributions from public.profiles where id = 'e0000000-0000-4000-8000-00000000000e'),
  'trusted/10', '10 accepted contributions + 30-day-old account -> trusted'
);
select is(
  (select role::text from public.profiles where id = 'f2000000-0000-4000-8000-0000000000f2'),
  'member', 'a trusted member who no longer meets the rules goes back to member'
);
select is(
  (select count(*)::int from cron.job where jobname in ('sabil-recompute-trust-levels', 'sabil-mark-stale-places')),
  2, 'both daily jobs are scheduled'
);

-- ---------------------------------------------------------------------------
-- GDPR
-- ---------------------------------------------------------------------------
set local role authenticated;
select public.test_act_as('b0000000-0000-4000-8000-00000000000b');
select is(
  jsonb_array_length(public.export_my_data() -> 'ratings'),
  1, 'export contains the user''s data'
);

select public.test_act_as('a0000000-0000-4000-8000-00000000000a');
select public.delete_my_account();
reset role;
select is(
  (select count(*)::int from auth.users where id = 'a0000000-0000-4000-8000-00000000000a')
    + (select count(*)::int from public.profiles where id = 'a0000000-0000-4000-8000-00000000000a'),
  0, 'deleting the account removes the user and the profile'
);
select is(
  (select coalesce(created_by::text, 'anonymous') from public.places where id = (select id from ids where name = 'own')),
  'anonymous', 'places added by a deleted account stay, without the author'
);

select * from finish();
rollback;
