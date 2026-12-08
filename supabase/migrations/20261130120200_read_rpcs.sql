-- Read-side RPCs (SPEC 5.2). All run as SECURITY INVOKER so RLS still applies.
-- Privacy: coordinates passed to these functions are never written anywhere.

-- Is the place open at the given moment, in the place's own time zone?
-- null = unknown hours.
create or replace function public.place_is_open(target public.places, at timestamptz default now())
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  local_ts timestamp;
  local_time time;
  today smallint;
  yesterday smallint;
begin
  if target.hours_type = 'always' then
    return true;
  elsif target.hours_type = 'unknown' then
    return null;
  end if;

  local_ts := at at time zone target.timezone;
  local_time := local_ts::time;
  today := (extract(isodow from local_ts)::int - 1)::smallint; -- 0 = Monday
  yesterday := ((today + 6) % 7)::smallint;

  return exists (
    select 1
    from public.place_hours h
    where h.place_id = target.id
      and (
        -- normal range today
        (h.weekday = today and h.opens < h.closes and local_time >= h.opens and local_time < h.closes)
        -- overnight range that started today
        or (h.weekday = today and h.closes < h.opens and local_time >= h.opens)
        -- overnight range that started yesterday
        or (h.weekday = yesterday and h.closes < h.opens and local_time < h.closes)
      )
  );
end;
$$;

-- "Not confirmed for a long time" (SPEC 6.3): display-only flag.
create or replace function public.place_is_stale(target public.places, at timestamptz default now())
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(target.last_confirmed_at, target.created_at) < at - interval '180 days';
$$;

-- Shared filter logic for map and list queries.
-- filters keys (all optional):
--   wudu: 'full' | 'any'   women: bool   verified_only: bool
--   include_closed: bool   open_now: bool
create or replace function public.place_matches(
  target public.places,
  categories public.place_category[],
  filters jsonb
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    target.status <> 'hidden'
    and (categories is null or cardinality(categories) = 0 or target.category = any (categories))
    and (coalesce((filters ->> 'include_closed')::boolean, false) or target.status <> 'closed')
    and (not coalesce((filters ->> 'verified_only')::boolean, false) or target.status = 'verified')
    and (
      filters ->> 'wudu' is null
      or (filters ->> 'wudu' = 'full' and target.wudu = 'full')
      or (filters ->> 'wudu' = 'any' and target.wudu in ('full', 'sink_only'))
    )
    and (not coalesce((filters ->> 'women')::boolean, false) or target.women_section in ('separate', 'shared'))
    and (not coalesce((filters ->> 'open_now')::boolean, false) or coalesce(public.place_is_open(target), false));
$$;

-- Map view: light rows inside a bounding box, max 500.
create or replace function public.places_in_bbox(
  min_lng double precision,
  min_lat double precision,
  max_lng double precision,
  max_lat double precision,
  categories public.place_category[] default null,
  filters jsonb default null
)
returns table (
  id uuid,
  slug text,
  name text,
  category public.place_category,
  lng double precision,
  lat double precision,
  status public.place_status,
  wudu public.wudu_type,
  women_section public.women_type,
  capacity public.capacity_type,
  is_open boolean,
  is_stale boolean
)
language sql
stable
set search_path = ''
as $$
  select
    p.id, p.slug, p.name, p.category,
    extensions.st_x(p.location::extensions.geometry),
    extensions.st_y(p.location::extensions.geometry),
    p.status, p.wudu, p.women_section, p.capacity,
    public.place_is_open(p),
    public.place_is_stale(p)
  from public.places p
  where p.location operator(extensions.&&) extensions.st_makeenvelope(
          greatest(min_lng, -180), greatest(min_lat, -90),
          least(max_lng, 180), least(max_lat, 90), 4326
        )::extensions.geography
    and public.place_matches(p, categories, filters)
  order by (p.status = 'verified') desc, p.name
  limit 500;
$$;

-- List view: nearest places with distance in metres.
create or replace function public.nearby_places(
  lat double precision,
  lng double precision,
  radius_m int default 3000,
  result_limit int default 50,
  categories public.place_category[] default null,
  filters jsonb default null
)
returns table (
  id uuid,
  slug text,
  name text,
  category public.place_category,
  lng double precision,
  lat double precision,
  status public.place_status,
  wudu public.wudu_type,
  women_section public.women_type,
  capacity public.capacity_type,
  is_open boolean,
  is_stale boolean,
  distance_m double precision
)
language sql
stable
set search_path = ''
as $$
  with origin as (
    select extensions.st_setsrid(extensions.st_makepoint(nearby_places.lng, nearby_places.lat), 4326)::extensions.geography as g
  )
  select
    p.id, p.slug, p.name, p.category,
    extensions.st_x(p.location::extensions.geometry),
    extensions.st_y(p.location::extensions.geometry),
    p.status, p.wudu, p.women_section, p.capacity,
    public.place_is_open(p),
    public.place_is_stale(p),
    extensions.st_distance(p.location, o.g)
  from public.places p, origin o
  where extensions.st_dwithin(p.location, o.g, least(greatest(radius_m, 1), 50000))
    and public.place_matches(p, categories, filters)
  order by p.location operator(extensions.<->) o.g
  limit least(greatest(result_limit, 1), 200);
$$;

-- Full card: every field + approved photos + opening hours.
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
        jsonb_build_object('id', ph.id, 'storage_path', ph.storage_path, 'width', ph.width, 'height', ph.height)
        order by ph.created_at
      )
      from public.photos ph where ph.place_id = p.id and ph.status = 'approved'
    ), '[]'::jsonb)
  )
  from public.places p
  where p.id = place_detail.place_id and p.status <> 'hidden';
$$;

-- IDs for static generation of detail pages at build time (SPEC 2.1).
create or replace function public.place_static_paths()
returns table (id uuid, slug text, name text, updated_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select p.id, p.slug, p.name, p.updated_at
  from public.places p
  where p.status not in ('hidden')
  order by p.created_at;
$$;

grant execute on function public.places_in_bbox(double precision, double precision, double precision, double precision, public.place_category[], jsonb) to anon, authenticated;
grant execute on function public.nearby_places(double precision, double precision, int, int, public.place_category[], jsonb) to anon, authenticated;
grant execute on function public.place_detail(uuid) to anon, authenticated;
grant execute on function public.place_static_paths() to anon, authenticated;
