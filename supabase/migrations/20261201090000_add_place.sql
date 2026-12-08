-- Phase 2: adding places (SPEC 6.1, 6.6, 8.5).
-- Rules live in the database, not in the client, because client code can be bypassed (SPEC 12).
-- Errors are raised with a short message key that the UI translates (see messages/*.json "AddErrors").

-- ---------------------------------------------------------------------------
-- No links in user text (spam, SPEC 6.6)
-- ---------------------------------------------------------------------------
create or replace function public.contains_link(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    value ~* '(https?://|www\.|[a-z0-9-]+\.(com|net|org|info|biz|io|xyz|fr|de|tr|be|ch|eu|ru|co|me|app|site|online|shop)(/|\s|$))',
    false
  );
$$;

create or replace function public.places_reject_links()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.contains_link(new.name)
     or public.contains_link(new.address)
     or public.contains_link(new.notes)
     or public.contains_link(new.directions ->> 'fr')
     or public.contains_link(new.directions ->> 'tr')
     or public.contains_link(new.directions ->> 'en') then
    raise exception 'contains_link' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger places_reject_links
  before insert or update on public.places
  for each row execute function public.places_reject_links();

-- ---------------------------------------------------------------------------
-- Daily limits: 10 new places per user, 3 for accounts younger than 24 h (SPEC 6.6).
-- Applies to every insert made by a signed-in user, whatever the path.
-- ---------------------------------------------------------------------------
create or replace function public.places_enforce_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  account_created timestamptz;
  added_today int;
  daily_limit int;
begin
  if uid is null then
    return new; -- service role, seed, migrations
  end if;

  select u.created_at into account_created from auth.users u where u.id = uid;
  daily_limit := case when account_created > now() - interval '24 hours' then 3 else 10 end;

  select count(*) into added_today
  from public.places
  where created_by = uid and created_at > now() - interval '24 hours';

  if added_today >= daily_limit then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger places_enforce_rate_limit
  before insert on public.places
  for each row execute function public.places_enforce_rate_limit();

-- ---------------------------------------------------------------------------
-- History: every new place gets a "create" revision (SPEC 5.1 place_revisions).
-- ---------------------------------------------------------------------------
create or replace function public.places_log_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.place_revisions (place_id, changed_by, before, after, source)
  values (new.id, new.created_by, null, to_jsonb(new) - 'location', 'create');
  return new;
end;
$$;

create trigger places_log_create
  after insert on public.places
  for each row execute function public.places_log_create();

-- ---------------------------------------------------------------------------
-- Possible duplicates: same category within 50 m (SPEC 6.1).
-- Receives the coordinates of the place being added, never the user's position.
-- ---------------------------------------------------------------------------
create or replace function public.nearby_duplicates(
  lat double precision,
  lng double precision,
  category public.place_category
)
returns table (id uuid, slug text, name text, status public.place_status, distance_m double precision)
language sql
stable
set search_path = ''
as $$
  with origin as (
    select extensions.st_setsrid(
      extensions.st_makepoint(nearby_duplicates.lng, nearby_duplicates.lat), 4326
    )::extensions.geography as g
  )
  select p.id, p.slug, p.name, p.status, extensions.st_distance(p.location, o.g)
  from public.places p, origin o
  where p.category = nearby_duplicates.category
    and p.status <> 'hidden'
    and extensions.st_dwithin(p.location, o.g, 50)
  order by p.location operator(extensions.<->) o.g
  limit 10;
$$;

-- ---------------------------------------------------------------------------
-- Name search for the home search box (accent-insensitive via slugify).
-- ---------------------------------------------------------------------------
create or replace function public.search_places(query text, result_limit int default 8)
returns table (
  id uuid, slug text, name text, category public.place_category,
  lng double precision, lat double precision, status public.place_status, city text
)
language sql
stable
set search_path = ''
as $$
  select
    p.id, p.slug, p.name, p.category,
    extensions.st_x(p.location::extensions.geometry),
    extensions.st_y(p.location::extensions.geometry),
    p.status, p.city
  from public.places p
  where char_length(trim(query)) >= 2
    and p.status not in ('hidden', 'closed')
    and p.slug like '%' || public.slugify(query) || '%'
  order by (p.status = 'verified') desc, p.name
  limit least(greatest(result_limit, 1), 20);
$$;

-- ---------------------------------------------------------------------------
-- create_place: the only way the app adds a place (wizard, SPEC 8.5).
-- payload: { name, category, lng, lat, address?, city?, country_code?, wudu?, women_section?,
--            capacity?, hours_type?, hours?: [{weekday, opens, closes}], directions?, notes?,
--            not_private_home: true }
-- ---------------------------------------------------------------------------
create or replace function public.create_place(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  user_role public.user_role;
  muted timestamptz;
  new_id uuid;
  lng double precision := (payload ->> 'lng')::double precision;
  lat double precision := (payload ->> 'lat')::double precision;
  hours_kind public.hours_type := coalesce(payload ->> 'hours_type', 'unknown')::public.hours_type;
  range jsonb;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select role, muted_until into user_role, muted from public.profiles where id = uid;
  if not found then
    -- Token of an account that no longer exists (e.g. local database reset).
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if muted is not null and muted > now() then
    raise exception 'muted' using errcode = 'P0001';
  end if;

  -- SPEC 4.1: private homes are never allowed.
  if coalesce((payload ->> 'not_private_home')::boolean, false) is not true then
    raise exception 'private_home_not_confirmed' using errcode = 'P0001';
  end if;

  if lng is null or lat is null or lng not between -180 and 180 or lat not between -90 and 90 then
    raise exception 'invalid_location' using errcode = 'P0001';
  end if;

  insert into public.places (
    name, category, location, address, city, country_code,
    wudu, women_section, capacity, hours_type, directions, notes,
    created_by, confirm_count, last_confirmed_at
  ) values (
    trim(payload ->> 'name'),
    (payload ->> 'category')::public.place_category,
    extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography,
    nullif(trim(payload ->> 'address'), ''),
    nullif(trim(payload ->> 'city'), ''),
    nullif(upper(payload ->> 'country_code'), ''),
    coalesce(payload ->> 'wudu', 'unknown')::public.wudu_type,
    coalesce(payload ->> 'women_section', 'unknown')::public.women_type,
    coalesce(payload ->> 'capacity', 'unknown')::public.capacity_type,
    hours_kind,
    nullif(jsonb_strip_nulls(coalesce(payload -> 'directions', '{}'::jsonb)), '{}'::jsonb),
    nullif(trim(payload ->> 'notes'), ''),
    uid,
    -- SPEC 6.1: a trusted (or higher) member's own addition counts as one confirmation.
    case when user_role in ('trusted', 'moderator', 'admin') then 1 else 0 end,
    case when user_role in ('trusted', 'moderator', 'admin') then now() else null end
  )
  returning id into new_id;

  if hours_kind = 'custom' then
    for range in select * from jsonb_array_elements(coalesce(payload -> 'hours', '[]'::jsonb)) loop
      insert into public.place_hours (place_id, weekday, opens, closes)
      values (new_id, (range ->> 'weekday')::smallint, (range ->> 'opens')::time, (range ->> 'closes')::time);
    end loop;
  end if;

  return new_id;
end;
$$;

revoke execute on function public.create_place(jsonb) from public, anon;
grant execute on function public.create_place(jsonb) to authenticated;
grant execute on function public.nearby_duplicates(double precision, double precision, public.place_category) to anon, authenticated;
grant execute on function public.search_places(text, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Display names are public: no links there either.
-- ---------------------------------------------------------------------------
create or replace function public.profiles_reject_links()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.contains_link(new.display_name) then
    raise exception 'contains_link' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger profiles_reject_links
  before insert or update of display_name on public.profiles
  for each row execute function public.profiles_reject_links();
