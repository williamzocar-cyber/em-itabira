-- Phase 3: keeping places up to date (SPEC 6), ratings, edits, reports, trust levels,
-- account deletion and data export (SPEC 8.6). All rules run in the database.
-- Errors use short message keys translated by the UI (messages/*.json "CommunityErrors").

-- ---------------------------------------------------------------------------
-- When did the status last change? Needed for "2 confirmations after maybe_closed"
-- and to ignore "no longer valid" votes cast before a place was re-verified.
-- ---------------------------------------------------------------------------
alter table public.places add column status_changed_at timestamptz not null default now();
update public.places set status_changed_at = coalesce(last_confirmed_at, created_at);

create or replace function public.places_track_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    new.status_changed_at := now();
  end if;
  return new;
end;
$$;

create trigger places_track_status_change
  before update of status on public.places
  for each row execute function public.places_track_status_change();

-- One "no repeat within 30 days" lookup per user and place.
create index confirmations_user_recent_idx on public.confirmations (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Status rules (SPEC 6.2, 6.3). Idempotent: safe to run any time.
-- ---------------------------------------------------------------------------
create or replace function public.apply_status_rules(target_place_id uuid)
returns public.place_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.places;
  negatives int;
  positives_since int;
begin
  select * into p from public.places where id = target_place_id for update;
  if not found or p.status in ('closed', 'hidden') then
    return p.status;
  end if;

  -- 2 different users said "no longer valid" in the last 60 days (and after the
  -- place last became verified/unverified) -> maybe_closed.
  if p.status in ('unverified', 'verified') then
    select count(distinct user_id) into negatives
    from public.confirmations
    where place_id = p.id
      and not is_still_valid
      and created_at > greatest(now() - interval '60 days', p.status_changed_at);
    if negatives >= 2 then
      update public.places set status = 'maybe_closed' where id = p.id;
      return 'maybe_closed';
    end if;
  end if;

  -- maybe_closed + 2 positive confirmations afterwards -> verified again.
  if p.status = 'maybe_closed' then
    select count(distinct user_id) into positives_since
    from public.confirmations
    where place_id = p.id and is_still_valid and created_at >= p.status_changed_at;
    if positives_since >= 2 then
      update public.places set status = 'verified' where id = p.id;
      return 'verified';
    end if;
  end if;

  -- 3 confirmations (a trusted creator counts as 1) -> verified.
  if p.status = 'unverified' and p.confirm_count >= 3 then
    update public.places set status = 'verified' where id = p.id;
    return 'verified';
  end if;

  return p.status;
end;
$$;

-- ---------------------------------------------------------------------------
-- "Still valid" / "No longer valid" (SPEC 6.4)
-- ---------------------------------------------------------------------------
create or replace function public.confirm_place(target_place_id uuid, is_still_valid boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  muted timestamptz;
  p public.places;
  today_count int;
  already_positive boolean;
  new_status public.place_status;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select muted_until into muted from public.profiles where id = uid;
  if not found then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if muted is not null and muted > now() then
    raise exception 'muted' using errcode = 'P0001';
  end if;

  select * into p from public.places where id = target_place_id;
  if not found or p.status = 'hidden' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  -- The person who added a place cannot confirm it themselves (SPEC 6.2),
  -- but may report that it closed.
  if is_still_valid and p.created_by = uid then
    raise exception 'own_place' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.confirmations
    where place_id = p.id and user_id = uid and created_at > now() - interval '30 days'
  ) then
    raise exception 'already_confirmed' using errcode = 'P0001';
  end if;

  select count(*) into today_count
  from public.confirmations
  where user_id = uid and created_at > now() - interval '24 hours';
  if today_count >= 50 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  select exists (
    select 1 from public.confirmations
    where place_id = p.id and user_id = uid and confirmations.is_still_valid
  ) into already_positive;

  insert into public.confirmations (place_id, user_id, is_still_valid)
  values (p.id, uid, confirm_place.is_still_valid);

  if is_still_valid then
    update public.places
    set last_confirmed_at = now(),
        confirm_count = confirm_count + case when already_positive then 0 else 1 end
    where id = p.id;
  end if;

  new_status := public.apply_status_rules(p.id);

  return jsonb_build_object(
    'status', new_status,
    'confirm_count', (select confirm_count from public.places where id = p.id)
  );
end;
$$;

-- When did the current user last vote on this place? (to show "thanks" instead of buttons)
create or replace function public.my_confirmation(target_place_id uuid)
returns table (is_still_valid boolean, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.is_still_valid, c.created_at
  from public.confirmations c
  where c.place_id = target_place_id
    and c.user_id = (select auth.uid())
    and c.created_at > now() - interval '30 days'
  order by c.created_at desc
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Ratings: cached averages on places (SPEC 4, 5.1)
-- ---------------------------------------------------------------------------
create or replace function public.ratings_refresh_place()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.place_id, old.place_id);
begin
  update public.places p set
    avg_cleanliness = s.c,
    avg_accessibility = s.a,
    avg_safety = s.s,
    rating_count = s.n
  from (
    select
      round(avg(cleanliness)::numeric, 1) as c,
      round(avg(accessibility)::numeric, 1) as a,
      round(avg(safety)::numeric, 1) as s,
      count(*)::int as n
    from public.ratings where place_id = target
  ) s
  where p.id = target;
  return null;
end;
$$;

create trigger ratings_refresh_place
  after insert or update or delete on public.ratings
  for each row execute function public.ratings_refresh_place();

-- All three scores are required when rating from the app.
alter table public.ratings
  alter column cleanliness set not null,
  alter column accessibility set not null,
  alter column safety set not null;

-- ---------------------------------------------------------------------------
-- Edits (SPEC 6.5)
-- ---------------------------------------------------------------------------
create table public.edit_suggestion_votes (
  suggestion_id uuid not null references public.edit_suggestions on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  approve boolean not null,
  created_at timestamptz not null default now(),
  primary key (suggestion_id, user_id)
);
alter table public.edit_suggestion_votes enable row level security;

create policy "suggestion votes: voters read their own"
  on public.edit_suggestion_votes for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Only these fields can be edited from the app.
create or replace function public.clean_place_changes(changes jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from jsonb_each(coalesce(changes, '{}'::jsonb))
  where key in (
    'name', 'category', 'lng', 'lat', 'address', 'city', 'wudu', 'women_section',
    'capacity', 'hours_type', 'hours', 'directions', 'notes'
  );
$$;

-- Snapshot used for revisions: place fields + coordinates + opening hours.
create or replace function public.place_snapshot(target_place_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select (to_jsonb(p) - 'location') || jsonb_build_object(
    'lng', extensions.st_x(p.location::extensions.geometry),
    'lat', extensions.st_y(p.location::extensions.geometry),
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object(
        'weekday', h.weekday, 'opens', to_char(h.opens, 'HH24:MI'), 'closes', to_char(h.closes, 'HH24:MI')
      ) order by h.weekday, h.opens)
      from public.place_hours h where h.place_id = p.id
    ), '[]'::jsonb)
  )
  from public.places p where p.id = target_place_id;
$$;

-- Applies changes and writes a revision (before/after) so it can be undone (SPEC 6.5).
create or replace function public.apply_place_changes(
  target_place_id uuid,
  changes jsonb,
  actor uuid,
  change_source text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before_state jsonb := public.place_snapshot(target_place_id);
  c jsonb := public.clean_place_changes(changes);
  range jsonb;
begin
  update public.places p set
    name = case when c ? 'name' then trim(c ->> 'name') else p.name end,
    category = case when c ? 'category' then (c ->> 'category')::public.place_category else p.category end,
    location = case when c ? 'lng' and c ? 'lat'
      then extensions.st_setsrid(extensions.st_makepoint((c ->> 'lng')::float8, (c ->> 'lat')::float8), 4326)::extensions.geography
      else p.location end,
    address = case when c ? 'address' then nullif(trim(c ->> 'address'), '') else p.address end,
    city = case when c ? 'city' then nullif(trim(c ->> 'city'), '') else p.city end,
    wudu = case when c ? 'wudu' then (c ->> 'wudu')::public.wudu_type else p.wudu end,
    women_section = case when c ? 'women_section' then (c ->> 'women_section')::public.women_type else p.women_section end,
    capacity = case when c ? 'capacity' then (c ->> 'capacity')::public.capacity_type else p.capacity end,
    hours_type = case when c ? 'hours_type' then (c ->> 'hours_type')::public.hours_type else p.hours_type end,
    directions = case when c ? 'directions'
      then nullif(jsonb_strip_nulls(coalesce(c -> 'directions', '{}'::jsonb)), '{}'::jsonb)
      else p.directions end,
    notes = case when c ? 'notes' then nullif(trim(c ->> 'notes'), '') else p.notes end
  where p.id = target_place_id;

  if c ? 'hours' then
    delete from public.place_hours where place_id = target_place_id;
    for range in select * from jsonb_array_elements(coalesce(c -> 'hours', '[]'::jsonb)) loop
      insert into public.place_hours (place_id, weekday, opens, closes)
      values (target_place_id, (range ->> 'weekday')::smallint, (range ->> 'opens')::time, (range ->> 'closes')::time);
    end loop;
  end if;

  insert into public.place_revisions (place_id, changed_by, before, after, source)
  values (target_place_id, actor, before_state, public.place_snapshot(target_place_id), change_source);
end;
$$;

-- Members suggest, trusted members and moderators edit directly.
-- Returns 'applied' or 'suggested'.
create or replace function public.edit_place(target_place_id uuid, changes jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  user_role public.user_role;
  muted timestamptz;
  c jsonb := public.clean_place_changes(changes);
  p_status public.place_status;
  today_count int;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select role, muted_until into user_role, muted from public.profiles where id = uid;
  if not found then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if muted is not null and muted > now() then
    raise exception 'muted' using errcode = 'P0001';
  end if;

  select status into p_status from public.places where id = target_place_id;
  if not found or p_status = 'hidden' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if c = '{}'::jsonb then
    raise exception 'no_changes' using errcode = 'P0001';
  end if;

  -- Same text rules as the places table, checked before anything is stored.
  if public.contains_link(c ->> 'name') or public.contains_link(c ->> 'address')
     or public.contains_link(c ->> 'notes') or public.contains_link(c -> 'directions' ->> 'fr')
     or public.contains_link(c -> 'directions' ->> 'tr') or public.contains_link(c -> 'directions' ->> 'en') then
    raise exception 'contains_link' using errcode = 'P0001';
  end if;

  if user_role in ('trusted', 'moderator', 'admin') then
    perform public.apply_place_changes(
      target_place_id, c, uid,
      case when user_role = 'trusted' then 'trusted_edit' else 'moderator' end
    );
    return 'applied';
  end if;

  select count(*) into today_count
  from public.edit_suggestions where user_id = uid and created_at > now() - interval '24 hours';
  if today_count >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.edit_suggestions (place_id, user_id, changes) values (target_place_id, uid, c);
  return 'suggested';
end;
$$;

-- Who may review a suggestion: a regional moderator/admin, or a trusted member
-- who has confirmed this place (SPEC 6.5) and did not write the suggestion.
create or replace function public.can_review_suggestions(target_place_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_moderator_for_place(target_place_id) or (
    public.current_user_role() = 'trusted'
    and exists (
      select 1 from public.confirmations c
      where c.place_id = target_place_id and c.user_id = (select auth.uid()) and c.is_still_valid
    )
  );
$$;

create or replace function public.pending_suggestions(target_place_id uuid)
returns table (id uuid, changes jsonb, created_at timestamptz, author_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.changes, s.created_at, pp.display_name
  from public.edit_suggestions s
  left join public.public_profiles pp on pp.id = s.user_id
  where s.place_id = target_place_id
    and s.status = 'pending'
    and s.user_id is distinct from (select auth.uid())
    and public.can_review_suggestions(target_place_id)
    and not exists (
      select 1 from public.edit_suggestion_votes v
      where v.suggestion_id = s.id and v.user_id = (select auth.uid())
    )
  order by s.created_at;
$$;

-- Returns the suggestion status after the vote: 'pending', 'approved' or 'rejected'.
create or replace function public.review_suggestion(target_suggestion_id uuid, approve boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.edit_suggestions;
  is_moderator boolean;
  approvals int;
  rejections int;
  decision public.moderation_status;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select * into s from public.edit_suggestions where id = target_suggestion_id for update;
  if not found or s.status <> 'pending' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if s.user_id = uid or not public.can_review_suggestions(s.place_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  insert into public.edit_suggestion_votes (suggestion_id, user_id, approve)
  values (s.id, uid, review_suggestion.approve)
  on conflict (suggestion_id, user_id) do update set approve = excluded.approve, created_at = now();

  is_moderator := public.is_moderator_for_place(s.place_id);
  if is_moderator then
    decision := case when approve then 'approved' else 'rejected' end;
  else
    select count(*) filter (where v.approve), count(*) filter (where not v.approve)
    into approvals, rejections
    from public.edit_suggestion_votes v
    where v.suggestion_id = s.id;
    decision := case when approvals >= 2 then 'approved' when rejections >= 2 then 'rejected' else 'pending' end;
  end if;

  if decision = 'pending' then
    return 'pending';
  end if;

  if decision = 'approved' then
    perform public.apply_place_changes(s.place_id, s.changes, s.user_id, 'suggestion_approved');
  end if;
  update public.edit_suggestions
  set status = decision, reviewed_by = uid, reviewed_at = now()
  where id = s.id;

  if is_moderator then
    insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
    values (uid, 'suggestion_' || decision::text, 'edit_suggestions', s.id, s.changes);
  end if;
  return decision::text;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports (SPEC 5.1, 6.3)
-- ---------------------------------------------------------------------------
create or replace function public.report_place(
  target_place_id uuid,
  reason public.report_reason,
  details text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  muted timestamptz;
  p_status public.place_status;
  today_count int;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select muted_until into muted from public.profiles where id = uid;
  if not found then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if muted is not null and muted > now() then
    raise exception 'muted' using errcode = 'P0001';
  end if;
  select status into p_status from public.places where id = target_place_id;
  if not found or p_status = 'hidden' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if public.contains_link(details) then
    raise exception 'contains_link' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.reports r
    where r.place_id = target_place_id and r.user_id = uid
      and r.reason = report_place.reason and r.status = 'pending'
  ) then
    raise exception 'already_reported' using errcode = 'P0001';
  end if;
  select count(*) into today_count
  from public.reports where user_id = uid and created_at > now() - interval '24 hours';
  if today_count >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.reports (place_id, user_id, reason, details)
  values (target_place_id, uid, reason, nullif(trim(details), ''));

  -- SPEC 6.3: a "permanently closed" report moves the place to maybe_closed.
  if reason = 'closed_permanently' and p_status in ('unverified', 'verified') then
    update public.places set status = 'maybe_closed' where id = target_place_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Trust levels (SPEC 3): daily job
-- trusted = >= 10 accepted contributions AND account >= 30 days
--           AND < 20 % rejected among contributions decided in the last 90 days.
-- Accepted contribution = an added place that is now verified, or an approved
-- suggestion (approved photos are added in phase 4).
-- ---------------------------------------------------------------------------
create or replace function public.recompute_trust_levels()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed int;
begin
  with stats as (
    select
      pr.id,
      u.created_at as account_created,
      (select count(*) from public.places pl where pl.created_by = pr.id and pl.status = 'verified')
        + (select count(*) from public.edit_suggestions s where s.user_id = pr.id and s.status = 'approved')
        as accepted,
      (select count(*) from public.edit_suggestions s where s.user_id = pr.id and s.status = 'rejected')
        as rejected,
      (select count(*) from public.edit_suggestions s
        where s.user_id = pr.id and s.status = 'rejected' and s.reviewed_at > now() - interval '90 days')
        as rejected_90,
      (select count(*) from public.edit_suggestions s
        where s.user_id = pr.id and s.status in ('approved', 'rejected') and s.reviewed_at > now() - interval '90 days')
        + (select count(*) from public.places pl
            where pl.created_by = pr.id and pl.status = 'verified' and pl.created_at > now() - interval '90 days')
        as decided_90
    from public.profiles pr
    join auth.users u on u.id = pr.id
  ),
  earned as (
    select
      id, accepted, rejected,
      case
        when accepted >= 10
          and account_created <= now() - interval '30 days'
          and (decided_90 = 0 or rejected_90::numeric / decided_90 < 0.2)
        then 'trusted'::public.user_role
        else 'member'::public.user_role
      end as earned_role
    from stats
  )
  update public.profiles pr set
    accepted_contributions = n.accepted,
    rejected_contributions = n.rejected,
    role = case when pr.role in ('moderator', 'admin') then pr.role else n.earned_role end
  from earned n
  where pr.id = n.id
    and (pr.accepted_contributions, pr.rejected_contributions, pr.role)
        is distinct from (n.accepted, n.rejected,
                          case when pr.role in ('moderator', 'admin') then pr.role else n.earned_role end);
  get diagnostics changed = row_count;
  return changed;
end;
$$;

-- Daily safety net for SPEC 6.3: re-checks the status rules of places with recent
-- votes (e.g. if a rule changed). The "not confirmed for 180 days" flag is display-only
-- and computed on the fly (place_is_stale), so nothing is stored for it.
create or replace function public.mark_stale_places()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
  checked int := 0;
begin
  for pid in
    select distinct c.place_id from public.confirmations c where c.created_at > now() - interval '61 days'
    union
    select id from public.places where status = 'maybe_closed'
  loop
    perform public.apply_status_rules(pid);
    checked := checked + 1;
  end loop;
  return checked;
end;
$$;

-- Daily jobs (UTC). Re-running this migration replaces them.
select cron.schedule('sabil-recompute-trust-levels', '15 2 * * *', $$select public.recompute_trust_levels()$$);
select cron.schedule('sabil-mark-stale-places', '30 2 * * *', $$select public.mark_stale_places()$$);

-- ---------------------------------------------------------------------------
-- GDPR (SPEC 8.6, 12): download my data, delete my account.
-- ---------------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at)
                from auth.users u where u.id = (select auth.uid())),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = (select auth.uid())),
    'places_added', coalesce((select jsonb_agg(public.place_snapshot(pl.id))
                              from public.places pl where pl.created_by = (select auth.uid())), '[]'::jsonb),
    'confirmations', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id')
                               from public.confirmations c where c.user_id = (select auth.uid())), '[]'::jsonb),
    'ratings', coalesce((select jsonb_agg(to_jsonb(r) - 'user_id')
                         from public.ratings r where r.user_id = (select auth.uid())), '[]'::jsonb),
    'edit_suggestions', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id')
                                  from public.edit_suggestions s where s.user_id = (select auth.uid())), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(to_jsonb(r) - 'user_id')
                         from public.reports r where r.user_id = (select auth.uid())), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(to_jsonb(ph) - 'user_id')
                        from public.photos ph where ph.user_id = (select auth.uid())), '[]'::jsonb)
  )
  where (select auth.uid()) is not null;
$$;

-- Personal data is removed; added places stay and show "Volunteer" (SPEC 8.6).
-- Votes and ratings are deleted with the profile (foreign keys), place statuses stay.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  update public.places set created_by = null where created_by = uid;
  update public.place_revisions set changed_by = null where changed_by = uid;
  delete from auth.users where id = uid; -- cascades to profiles
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissions: write RPCs for signed-in users only; internals not callable.
-- ---------------------------------------------------------------------------
revoke execute on function public.apply_status_rules(uuid) from public, anon, authenticated;
revoke execute on function public.apply_place_changes(uuid, jsonb, uuid, text) from public, anon, authenticated;
revoke execute on function public.recompute_trust_levels() from public, anon, authenticated;
revoke execute on function public.mark_stale_places() from public, anon, authenticated;
revoke execute on function public.place_snapshot(uuid) from public, anon, authenticated;

revoke execute on function public.confirm_place(uuid, boolean) from public, anon;
revoke execute on function public.my_confirmation(uuid) from public, anon;
revoke execute on function public.edit_place(uuid, jsonb) from public, anon;
revoke execute on function public.pending_suggestions(uuid) from public, anon;
revoke execute on function public.review_suggestion(uuid, boolean) from public, anon;
revoke execute on function public.report_place(uuid, public.report_reason, text) from public, anon;
revoke execute on function public.export_my_data() from public, anon;
revoke execute on function public.delete_my_account() from public, anon;

grant execute on function public.confirm_place(uuid, boolean) to authenticated;
grant execute on function public.my_confirmation(uuid) to authenticated;
grant execute on function public.edit_place(uuid, jsonb) to authenticated;
grant execute on function public.pending_suggestions(uuid) to authenticated;
grant execute on function public.review_suggestion(uuid, boolean) to authenticated;
grant execute on function public.report_place(uuid, public.report_reason, text) to authenticated;
grant execute on function public.export_my_data() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
