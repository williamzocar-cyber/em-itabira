-- Row Level Security for every table (SPEC 5.3). Writes that need business rules
-- (confirmations, moderation, rate limits) go through RPCs in later phases.

alter table public.profiles enable row level security;
alter table public.moderator_regions enable row level security;
alter table public.moderator_regions_users enable row level security;
alter table public.places enable row level security;
alter table public.place_hours enable row level security;
alter table public.confirmations enable row level security;
alter table public.ratings enable row level security;
alter table public.photos enable row level security;
alter table public.edit_suggestions enable row level security;
alter table public.place_revisions enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_log enable row level security;

-- ---------------------------------------------------------------------------
-- profiles: owner and admin only; everybody else uses public_profiles.
-- Users may change only display_name and preferred_locale.
-- ---------------------------------------------------------------------------
create policy "profiles: owner or admin can read"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or public.is_admin());

create policy "profiles: owner can update"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "profiles: admin can update"
  on public.profiles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, preferred_locale) on public.profiles to authenticated;

revoke all on public.public_profiles from anon, authenticated;
grant select on public.public_profiles to anon, authenticated;

-- ---------------------------------------------------------------------------
-- moderator regions
-- ---------------------------------------------------------------------------
create policy "regions: everyone can read"
  on public.moderator_regions for select
  to anon, authenticated
  using (true);

create policy "regions: admin can manage"
  on public.moderator_regions for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "region users: admin or the moderator can read"
  on public.moderator_regions_users for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "region users: admin can manage"
  on public.moderator_regions_users for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- places
-- ---------------------------------------------------------------------------
create policy "places: everyone reads non-hidden places"
  on public.places for select
  to anon, authenticated
  using (status <> 'hidden');

create policy "places: moderators read hidden places in their region"
  on public.places for select
  to authenticated
  using (status = 'hidden' and public.is_moderator_at(location));

create policy "places: signed-in, non-muted members can add"
  on public.places for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and status = 'unverified'
    and confirm_count = 0
    and public.is_not_muted()
  );

create policy "places: trusted members and admins can update"
  on public.places for update
  to authenticated
  using (public.current_user_role() in ('trusted', 'admin'))
  with check (public.current_user_role() in ('trusted', 'admin'));

create policy "places: moderators can update in their region"
  on public.places for update
  to authenticated
  using (public.is_moderator_at(location))
  with check (public.is_moderator_at(location));

create policy "places: admin can delete"
  on public.places for delete
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- place_hours: readable with the place; writable by whoever may edit the place
-- ---------------------------------------------------------------------------
create policy "hours: readable when the place is"
  on public.place_hours for select
  to anon, authenticated
  using (exists (select 1 from public.places p where p.id = place_id));

create policy "hours: place creator can add right after creating"
  on public.place_hours for insert
  to authenticated
  with check (exists (
    select 1 from public.places p
    where p.id = place_id
      and p.created_by = (select auth.uid())
      and p.created_at > now() - interval '1 hour'
  ));

create policy "hours: editors can manage"
  on public.place_hours for all
  to authenticated
  using (
    public.current_user_role() in ('trusted', 'admin')
    or public.is_moderator_for_place(place_id)
  )
  with check (
    public.current_user_role() in ('trusted', 'admin')
    or public.is_moderator_for_place(place_id)
  );

-- ---------------------------------------------------------------------------
-- confirmations: inserted through confirm_place() only (phase 3)
-- ---------------------------------------------------------------------------
create policy "confirmations: owner or moderator can read"
  on public.confirmations for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_moderator_for_place(place_id));

-- ---------------------------------------------------------------------------
-- ratings: only averages are public (cached on places)
-- ---------------------------------------------------------------------------
create policy "ratings: owner can read"
  on public.ratings for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "ratings: non-muted members rate as themselves"
  on public.ratings for insert
  to authenticated
  with check (user_id = (select auth.uid()) and public.is_not_muted());

create policy "ratings: owner can change"
  on public.ratings for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- photos: never public before approval (SPEC 6.6, 7)
-- ---------------------------------------------------------------------------
create policy "photos: everyone reads approved photos"
  on public.photos for select
  to anon, authenticated
  using (status = 'approved' and exists (select 1 from public.places p where p.id = place_id));

create policy "photos: owner reads own photos"
  on public.photos for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "photos: moderators read photos in their region"
  on public.photos for select
  to authenticated
  using (public.is_moderator_for_place(place_id));

create policy "photos: non-muted members upload as pending"
  on public.photos for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
    and public.is_not_muted()
  );

create policy "photos: moderators review in their region"
  on public.photos for update
  to authenticated
  using (public.is_moderator_for_place(place_id))
  with check (public.is_moderator_for_place(place_id));

-- ---------------------------------------------------------------------------
-- edit_suggestions and reports: owner + regional moderator / admin
-- ---------------------------------------------------------------------------
create policy "suggestions: owner or moderator can read"
  on public.edit_suggestions for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_moderator_for_place(place_id));

create policy "suggestions: non-muted members suggest as themselves"
  on public.edit_suggestions for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
    and public.is_not_muted()
  );

create policy "suggestions: moderators review"
  on public.edit_suggestions for update
  to authenticated
  using (public.is_moderator_for_place(place_id))
  with check (public.is_moderator_for_place(place_id));

create policy "reports: owner or moderator can read"
  on public.reports for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_admin()
    or (place_id is not null and public.is_moderator_for_place(place_id))
  );

create policy "reports: non-muted members report as themselves"
  on public.reports for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and resolved_by is null
    and public.is_not_muted()
  );

create policy "reports: moderators resolve"
  on public.reports for update
  to authenticated
  using (public.is_admin() or (place_id is not null and public.is_moderator_for_place(place_id)))
  with check (public.is_admin() or (place_id is not null and public.is_moderator_for_place(place_id)));

-- ---------------------------------------------------------------------------
-- History and audit: moderators/admins read; rows are written by RPCs/triggers
-- ---------------------------------------------------------------------------
create policy "revisions: moderators can read"
  on public.place_revisions for select
  to authenticated
  using (public.is_moderator_for_place(place_id));

create policy "moderation log: admin or the acting moderator can read"
  on public.moderation_log for select
  to authenticated
  using (public.is_admin() or moderator_id = (select auth.uid()));
