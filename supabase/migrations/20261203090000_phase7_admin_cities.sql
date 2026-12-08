-- Phase 7: moderators work everywhere by default, admin screen RPCs, city pages.

-- ---------------------------------------------------------------------------
-- Moderators without a region moderate everywhere (decision: 1 December 2026,
-- SPEC 3). A moderator linked to one or more regions stays limited to them, so
-- regions remain available later if the project grows.
-- ---------------------------------------------------------------------------
create or replace function public.is_moderator_at(point extensions.geography)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or (
    coalesce(public.current_user_role() = 'moderator', false)
    and (
      not exists (
        select 1 from public.moderator_regions_users mru
        where mru.user_id = (select auth.uid())
      )
      or exists (
        select 1
        from public.moderator_regions_users mru
        join public.moderator_regions r on r.id = mru.region_id
        where mru.user_id = (select auth.uid())
          and extensions.st_covers(r.area, point)
      )
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Admin screen (SPEC 3, 8.1 /admin): list, add and remove moderators.
-- Allowed for admins, and for the database owner (SQL editor, auth.uid() null).
-- ---------------------------------------------------------------------------
create or replace function public.require_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.admin_list_moderators()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'email', u.email,
      'display_name', p.display_name,
      'role', p.role,
      'regions', coalesce((
        select jsonb_agg(r.name order by r.name)
        from public.moderator_regions_users mru
        join public.moderator_regions r on r.id = mru.region_id
        where mru.user_id = p.id
      ), '[]'::jsonb)
    ) order by p.role desc, lower(u.email))
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role in ('moderator', 'admin')
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_set_moderator(target_email text, make_moderator boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  target_role public.user_role;
begin
  perform public.require_admin();
  select u.id, p.role into target, target_role
  from auth.users u join public.profiles p on p.id = u.id
  where lower(u.email) = lower(trim(target_email));
  if target is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if target_role = 'admin' then
    raise exception 'is_admin' using errcode = 'P0001';
  end if;

  if make_moderator then
    update public.profiles set role = 'moderator' where id = target;
  else
    -- Back to member; the daily job gives the trusted level back if earned.
    update public.profiles set role = 'member' where id = target;
    delete from public.moderator_regions_users where user_id = target;
  end if;

  insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
  values (
    (select auth.uid()),
    case when make_moderator then 'moderator_added' else 'moderator_removed' end,
    'profiles', target, '{}'::jsonb
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- City pages (SPEC 8.1 /city/{slug}): built at build time, refreshed in the browser.
-- Closed and hidden places are not listed.
-- ---------------------------------------------------------------------------
create or replace function public.city_pages()
returns table (city text, country_code text, place_count int, updated_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select min(p.city), min(p.country_code), count(*)::int, max(coalesce(p.updated_at, p.created_at))
  from public.places p
  where p.status not in ('hidden', 'closed')
    and nullif(trim(p.city), '') is not null
  group by lower(trim(p.city))
  order by count(*) desc, min(p.city);
$$;

create or replace function public.city_places(city_name text)
returns table (
  id uuid, slug text, name text, category public.place_category,
  lng double precision, lat double precision, status public.place_status,
  address text, wudu public.wudu_type, women_section public.women_type
)
language sql
stable
set search_path = ''
as $$
  select p.id, p.slug, p.name, p.category,
         extensions.st_x(p.location::extensions.geometry),
         extensions.st_y(p.location::extensions.geometry),
         p.status, p.address, p.wudu, p.women_section
  from public.places p
  where p.status not in ('hidden', 'closed')
    and lower(trim(p.city)) = lower(trim(city_name))
  order by p.category, p.name
  limit 1000;
$$;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
revoke execute on function public.require_admin() from public, anon;
revoke execute on function public.admin_list_moderators() from public, anon;
revoke execute on function public.admin_set_moderator(text, boolean) from public, anon;
grant execute on function public.admin_list_moderators() to authenticated;
grant execute on function public.admin_set_moderator(text, boolean) to authenticated;

grant execute on function public.city_pages() to anon, authenticated;
grant execute on function public.city_places(text) to anon, authenticated;
