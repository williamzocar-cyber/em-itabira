-- Phase 4: photos (SPEC 7) and the moderation panel (SPEC 8.7).
--
-- Storage: two buckets instead of two folders in one bucket. Supabase makes a whole
-- bucket public or private, so a single public bucket would also expose pending
-- photos by URL. photos-pending is private; photos-public is public and only the
-- photo-review Edge Function (service role) writes to it.
-- Pending object path: {place_id}/{user_id}/{photo_id}.webp (+ _thumb.webp); .jpg on Safari,
-- which cannot encode WebP (the photo is re-encoded either way, so no metadata is kept).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('photos-pending', 'photos-pending', false, 3145728, array['image/webp', 'image/jpeg']),
  ('photos-public', 'photos-public', true, 3145728, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create or replace function public.is_uuid(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;

-- Members upload only into their own folder of an existing, visible place.
create policy "pending photos: members upload into their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'photos-pending'
    and public.is_uuid((storage.foldername(name))[1])
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_not_muted()
    and exists (
      select 1 from public.places p
      -- objects.name, not p.name: places also has a "name" column.
      where p.id = ((storage.foldername(objects.name))[1])::uuid and p.status <> 'hidden'
    )
  );

create policy "pending photos: owner and regional moderators can view"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'photos-pending'
    and (
      (storage.foldername(name))[2] = (select auth.uid())::text
      or (
        public.is_uuid((storage.foldername(name))[1])
        and public.is_moderator_for_place(((storage.foldername(name))[1])::uuid)
      )
    )
  );

-- ---------------------------------------------------------------------------
-- photos table additions
-- ---------------------------------------------------------------------------
alter table public.photos
  add column thumb_path text,
  add column position int not null default 0,
  add column is_cover boolean not null default false;

-- The row must point at the uploader's own pending folder for that place.
drop policy "photos: non-muted members upload as pending" on public.photos;
create policy "photos: non-muted members upload as pending"
  on public.photos for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
    and is_cover = false
    and storage_path like place_id::text || '/' || (select auth.uid())::text || '/%'
    and (thumb_path is null or thumb_path like place_id::text || '/' || (select auth.uid())::text || '/%')
    and public.is_not_muted()
  );

-- Moderators change photos only through the Edge Function / RPCs below.
drop policy "photos: moderators review in their region" on public.photos;

-- 20 photos per user per day (SPEC 6.6)
create or replace function public.photos_enforce_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if (select count(*) from public.photos
      where user_id = (select auth.uid()) and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger photos_enforce_rate_limit
  before insert on public.photos
  for each row execute function public.photos_enforce_rate_limit();

-- place_detail: approved photos with thumbnails, cover first.
create or replace function public.place_detail(place_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'slug', p.slug,
    'name', p.name,
    'category', p.category,
    'lng', extensions.st_x(p.location::extensions.geometry),
    'lat', extensions.st_y(p.location::extensions.geometry),
    'address', p.address,
    'city', p.city,
    'country_code', p.country_code,
    'timezone', p.timezone,
    'wudu', p.wudu,
    'women_section', p.women_section,
    'capacity', p.capacity,
    'hours_type', p.hours_type,
    'directions', p.directions,
    'notes', p.notes,
    'status', p.status,
    'confirm_count', p.confirm_count,
    'last_confirmed_at', p.last_confirmed_at,
    'avg_cleanliness', p.avg_cleanliness,
    'avg_accessibility', p.avg_accessibility,
    'avg_safety', p.avg_safety,
    'rating_count', p.rating_count,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'created_by_name', (select pp.display_name from public.public_profiles pp where pp.id = p.created_by),
    'is_open', public.place_is_open(p),
    'is_stale', public.place_is_stale(p),
    'hours', coalesce((
      select jsonb_agg(
        jsonb_build_object('weekday', h.weekday, 'opens', to_char(h.opens, 'HH24:MI'), 'closes', to_char(h.closes, 'HH24:MI'))
        order by h.weekday, h.opens
      )
      from public.place_hours h where h.place_id = p.id
    ), '[]'::jsonb),
    'photos', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', ph.id, 'storage_path', ph.storage_path, 'thumb_path', ph.thumb_path,
          'width', ph.width, 'height', ph.height
        )
        order by ph.is_cover desc, ph.position, ph.created_at
      )
      from public.photos ph where ph.place_id = p.id and ph.status = 'approved'
    ), '[]'::jsonb)
  )
  from public.places p
  where p.id = place_detail.place_id and p.status <> 'hidden';
$$;

-- ---------------------------------------------------------------------------
-- Photo review: the Edge Function asks (with the moderator's token) whether the
-- caller may review, moves the files with the service role, then records the result.
-- ---------------------------------------------------------------------------
create or replace function public.photo_review_info(target_photo_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ph public.photos;
begin
  select * into ph from public.photos where id = target_photo_id;
  if not found or ph.status <> 'pending' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not public.is_moderator_for_place(ph.place_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'photo_id', ph.id,
    'place_id', ph.place_id,
    'storage_path', ph.storage_path,
    'thumb_path', ph.thumb_path,
    'moderator_id', (select auth.uid()),
    'approved_count', (select count(*) from public.photos
                       where place_id = ph.place_id and status = 'approved')
  );
end;
$$;

create or replace function public.finish_photo_review(
  target_photo_id uuid,
  moderator uuid,
  approve boolean,
  reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ph public.photos;
begin
  select * into ph from public.photos where id = target_photo_id for update;
  if not found or ph.status <> 'pending' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  -- SPEC 7: at most 10 approved photos per place.
  if approve and (select count(*) from public.photos
                  where place_id = ph.place_id and status = 'approved') >= 10 then
    raise exception 'too_many_photos' using errcode = 'P0001';
  end if;

  update public.photos set
    status = case when approve then 'approved'::public.moderation_status else 'rejected'::public.moderation_status end,
    reviewed_by = moderator,
    reviewed_at = now(),
    reject_reason = case when approve then null else nullif(trim(reason), '') end,
    position = case when approve then (select coalesce(max(position), 0) + 1 from public.photos
                                       where place_id = ph.place_id and status = 'approved') else position end
  where id = ph.id;

  insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
  values (moderator, case when approve then 'photo_approved' else 'photo_rejected' end,
          'photos', ph.id, jsonb_build_object('place_id', ph.place_id, 'reason', reason));
end;
$$;

create or replace function public.set_cover_photo(target_photo_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ph public.photos;
begin
  select * into ph from public.photos where id = target_photo_id and status = 'approved';
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not public.is_moderator_for_place(ph.place_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  update public.photos set is_cover = (id = ph.id) where place_id = ph.place_id and status = 'approved';
  insert into public.moderation_log (moderator_id, action, target_table, target_id)
  values ((select auth.uid()), 'photo_cover', 'photos', ph.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderation queues (SPEC 8.7): only items in the caller's regions.
-- ---------------------------------------------------------------------------
create or replace function public.require_moderator()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.current_user_role() is distinct from 'moderator'
     and public.current_user_role() is distinct from 'admin' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.moderation_queue(tab text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform public.require_moderator();

  if tab = 'photos' then
    select coalesce(jsonb_agg(item order by item ->> 'created_at'), '[]'::jsonb) into result
    from (
      select jsonb_build_object(
        'id', ph.id, 'place_id', p.id, 'place_name', p.name, 'place_slug', p.slug,
        'storage_path', ph.storage_path, 'thumb_path', ph.thumb_path,
        'author_id', ph.user_id, 'author_name', pp.display_name, 'created_at', ph.created_at
      ) as item
      from public.photos ph
      join public.places p on p.id = ph.place_id
      left join public.public_profiles pp on pp.id = ph.user_id
      where ph.status = 'pending' and public.is_moderator_at(p.location)
      limit 100
    ) q;

  elsif tab = 'reports' then
    select coalesce(jsonb_agg(item order by item ->> 'created_at'), '[]'::jsonb) into result
    from (
      select jsonb_build_object(
        'id', r.id, 'place_id', p.id, 'place_name', p.name, 'place_slug', p.slug,
        'place_status', p.status, 'reason', r.reason, 'details', r.details,
        'author_id', r.user_id, 'author_name', pp.display_name, 'created_at', r.created_at
      ) as item
      from public.reports r
      join public.places p on p.id = r.place_id
      left join public.public_profiles pp on pp.id = r.user_id
      where r.status = 'pending' and public.is_moderator_at(p.location)
      limit 100
    ) q;

  elsif tab = 'suggestions' then
    -- Pending suggestions and recent direct edits (which can be reverted).
    select coalesce(jsonb_agg(item order by item ->> 'created_at' desc), '[]'::jsonb) into result
    from (
      select jsonb_build_object(
        'kind', 'suggestion', 'id', s.id, 'place_id', p.id, 'place_name', p.name, 'place_slug', p.slug,
        'changes', s.changes, 'author_id', s.user_id, 'author_name', pp.display_name,
        'created_at', s.created_at
      ) as item
      from public.edit_suggestions s
      join public.places p on p.id = s.place_id
      left join public.public_profiles pp on pp.id = s.user_id
      where s.status = 'pending' and public.is_moderator_at(p.location)
      union all
      select jsonb_build_object(
        'kind', 'revision', 'id', rv.id, 'place_id', p.id, 'place_name', p.name, 'place_slug', p.slug,
        'source', rv.source, 'before', rv.before, 'after', rv.after,
        'author_id', rv.changed_by, 'author_name', pp.display_name, 'created_at', rv.created_at
      )
      from public.place_revisions rv
      join public.places p on p.id = rv.place_id
      left join public.public_profiles pp on pp.id = rv.changed_by
      where rv.source in ('trusted_edit', 'suggestion_approved')
        and rv.created_at > now() - interval '30 days'
        and public.is_moderator_at(p.location)
      limit 100
    ) q;

  elsif tab in ('unverified', 'maybe_closed') then
    select coalesce(jsonb_agg(item order by item ->> 'created_at'), '[]'::jsonb) into result
    from (
      select jsonb_build_object(
        'id', p.id, 'place_name', p.name, 'place_slug', p.slug, 'place_id', p.id,
        'category', p.category, 'city', p.city, 'status', p.status,
        'confirm_count', p.confirm_count, 'author_id', p.created_by,
        'author_name', pp.display_name, 'created_at', p.created_at
      ) as item
      from public.places p
      left join public.public_profiles pp on pp.id = p.created_by
      where p.status = tab::public.place_status and public.is_moderator_at(p.location)
      limit 100
    ) q;
  else
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  return result;
end;
$$;

create or replace function public.moderation_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_moderator();
  return jsonb_build_object(
    'photos', (select count(*) from public.photos ph join public.places p on p.id = ph.place_id
               where ph.status = 'pending' and public.is_moderator_at(p.location)),
    'reports', (select count(*) from public.reports r join public.places p on p.id = r.place_id
                where r.status = 'pending' and public.is_moderator_at(p.location)),
    'suggestions', (select count(*) from public.edit_suggestions s join public.places p on p.id = s.place_id
                    where s.status = 'pending' and public.is_moderator_at(p.location)),
    'unverified', (select count(*) from public.places p
                   where p.status = 'unverified' and public.is_moderator_at(p.location)),
    'maybe_closed', (select count(*) from public.places p
                     where p.status = 'maybe_closed' and public.is_moderator_at(p.location))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderator actions. Every action is written to moderation_log (SPEC 8.7).
-- ---------------------------------------------------------------------------
create or replace function public.set_place_status(
  target_place_id uuid,
  new_status public.place_status,
  note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before_state jsonb;
  old_status public.place_status;
begin
  select status into old_status from public.places where id = target_place_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not public.is_moderator_for_place(target_place_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if old_status = new_status then
    return;
  end if;

  before_state := public.place_snapshot(target_place_id);
  update public.places set
    status = new_status,
    last_confirmed_at = case when new_status = 'verified' then now() else last_confirmed_at end
  where id = target_place_id;

  insert into public.place_revisions (place_id, changed_by, before, after, source)
  values (target_place_id, (select auth.uid()), before_state, public.place_snapshot(target_place_id), 'moderator');
  insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
  values ((select auth.uid()), 'place_' || new_status::text, 'places', target_place_id,
          jsonb_build_object('from', old_status, 'note', note));
end;
$$;

create or replace function public.resolve_report(target_report_id uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reports;
begin
  select * into r from public.reports where id = target_report_id for update;
  if not found or r.status <> 'pending' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not (public.is_admin() or (r.place_id is not null and public.is_moderator_for_place(r.place_id))) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  update public.reports set
    status = case when accept then 'approved'::public.moderation_status else 'rejected'::public.moderation_status end,
    resolved_by = (select auth.uid()),
    resolved_at = now()
  where id = r.id;
  insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
  values ((select auth.uid()), case when accept then 'report_accepted' else 'report_dismissed' end,
          'reports', r.id, jsonb_build_object('place_id', r.place_id, 'reason', r.reason));
end;
$$;

-- One click undo of an edit (SPEC 6.5): the previous state is applied again.
create or replace function public.revert_revision(target_revision_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rv public.place_revisions;
begin
  select * into rv from public.place_revisions where id = target_revision_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not public.is_moderator_for_place(rv.place_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if rv.before is null then
    raise exception 'cannot_revert' using errcode = 'P0001';
  end if;
  perform public.apply_place_changes(rv.place_id, rv.before, (select auth.uid()), 'moderator');
  insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
  values ((select auth.uid()), 'revision_reverted', 'place_revisions', rv.id,
          jsonb_build_object('place_id', rv.place_id));
end;
$$;

-- Temporarily mute a member (SPEC 3): they can still read, but not contribute.
create or replace function public.mute_user(target_user_id uuid, days int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_moderator();
  if days not between 1 and 90 then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.profiles where id = target_user_id and role in ('moderator', 'admin')) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  update public.profiles set muted_until = now() + make_interval(days => days) where id = target_user_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
  values ((select auth.uid()), 'user_muted', 'profiles', target_user_id, jsonb_build_object('days', days));
end;
$$;

-- Admin: make a member moderator of a region (SPEC 3). Run from SQL / Studio for now.
create or replace function public.admin_assign_moderator(target_email text, region_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  region uuid;
begin
  -- Allowed for admins, and for the database owner (SQL editor / Studio, where auth.uid() is null).
  if (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select id into target from auth.users where lower(email) = lower(target_email);
  select id into region from public.moderator_regions where name = region_name;
  if target is null or region is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  update public.profiles set role = 'moderator' where id = target and role <> 'admin';
  insert into public.moderator_regions_users (region_id, user_id) values (region, target)
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Trust levels now also count approved photos (SPEC 3, phase 3 note).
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
        + (select count(*) from public.photos ph where ph.user_id = pr.id and ph.status = 'approved')
        as accepted,
      (select count(*) from public.edit_suggestions s where s.user_id = pr.id and s.status = 'rejected')
        + (select count(*) from public.photos ph where ph.user_id = pr.id and ph.status = 'rejected')
        as rejected,
      (select count(*) from public.edit_suggestions s
        where s.user_id = pr.id and s.status = 'rejected' and s.reviewed_at > now() - interval '90 days')
        + (select count(*) from public.photos ph
            where ph.user_id = pr.id and ph.status = 'rejected' and ph.reviewed_at > now() - interval '90 days')
        as rejected_90,
      (select count(*) from public.edit_suggestions s
        where s.user_id = pr.id and s.status in ('approved', 'rejected') and s.reviewed_at > now() - interval '90 days')
        + (select count(*) from public.photos ph
            where ph.user_id = pr.id and ph.status in ('approved', 'rejected') and ph.reviewed_at > now() - interval '90 days')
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

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
revoke execute on function public.finish_photo_review(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.finish_photo_review(uuid, uuid, boolean, text) to service_role;
revoke execute on function public.admin_assign_moderator(text, text) from public, anon;
revoke execute on function public.require_moderator() from public, anon;

revoke execute on function public.photo_review_info(uuid) from public, anon;
revoke execute on function public.set_cover_photo(uuid) from public, anon;
revoke execute on function public.moderation_queue(text) from public, anon;
revoke execute on function public.moderation_counts() from public, anon;
revoke execute on function public.set_place_status(uuid, public.place_status, text) from public, anon;
revoke execute on function public.resolve_report(uuid, boolean) from public, anon;
revoke execute on function public.revert_revision(uuid) from public, anon;
revoke execute on function public.mute_user(uuid, int) from public, anon;

grant execute on function public.photo_review_info(uuid) to authenticated;
grant execute on function public.set_cover_photo(uuid) to authenticated;
grant execute on function public.moderation_queue(text) to authenticated;
grant execute on function public.moderation_counts() to authenticated;
grant execute on function public.set_place_status(uuid, public.place_status, text) to authenticated;
grant execute on function public.resolve_report(uuid, boolean) to authenticated;
grant execute on function public.revert_revision(uuid) to authenticated;
grant execute on function public.mute_user(uuid, int) to authenticated;
grant execute on function public.admin_assign_moderator(text, text) to authenticated;
