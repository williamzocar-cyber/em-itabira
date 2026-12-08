-- Sabil — initial schema (SPEC section 5).
-- Tables, enums, helper functions, triggers. RLS policies live in the next migration.

create extension if not exists postgis with schema extensions;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.place_category as enum (
  'mosque', 'musalla', 'restaurant_cafe', 'shop_mall', 'university_school',
  'workplace', 'rest_area', 'transport_hub', 'hospital', 'multifaith_room', 'other'
);
create type public.wudu_type as enum ('full', 'sink_only', 'none', 'unknown');
create type public.women_type as enum ('separate', 'shared', 'none', 'unknown');
create type public.capacity_type as enum ('xs', 's', 'm', 'l', 'xl', 'unknown');
create type public.hours_type as enum ('always', 'custom', 'unknown');
create type public.place_status as enum ('unverified', 'verified', 'maybe_closed', 'closed', 'hidden');
create type public.user_role as enum ('member', 'trusted', 'moderator', 'admin');
create type public.moderation_status as enum ('pending', 'approved', 'rejected');
create type public.report_reason as enum (
  'closed_permanently', 'wrong_location', 'wrong_info', 'private_home',
  'inappropriate_photo', 'spam', 'other'
);

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- URL slug from a place name: lowercase ASCII, dashes, max 80 chars.
create or replace function public.slugify(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(
      left(
        trim(both '-' from regexp_replace(
          lower(translate(
            value,
            'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïİıÑñÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿŞşĞğŒœÆæ',
            'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiIiNnOOOOOOooooooUUUUuuuuYyySsGgOoAa'
          )),
          '[^a-z0-9]+', '-', 'g'
        )),
        80
      ),
      ''
    ),
    'place'
  );
$$;

-- ---------------------------------------------------------------------------
-- profiles: 1-1 with auth.users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text check (char_length(display_name) between 1 and 60),
  role public.user_role not null default 'member',
  preferred_locale text not null default 'fr' check (preferred_locale in ('fr', 'tr', 'en')),
  accepted_contributions int not null default 0,
  rejected_contributions int not null default 0,
  muted_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile automatically for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Public part of a profile: only the display name (SPEC 5.3).
-- Runs with the owner's rights on purpose so it can bypass profiles RLS for this one column.
create view public.public_profiles
with (security_barrier = true)
as
  select id, display_name from public.profiles;

-- ---------------------------------------------------------------------------
-- Moderator regions
-- ---------------------------------------------------------------------------
create table public.moderator_regions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area extensions.geography(MultiPolygon, 4326) not null,
  created_at timestamptz not null default now()
);
create index moderator_regions_area_idx on public.moderator_regions using gist (area);

create table public.moderator_regions_users (
  region_id uuid not null references public.moderator_regions on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (region_id, user_id)
);

-- ---------------------------------------------------------------------------
-- places
-- ---------------------------------------------------------------------------
create table public.places (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null check (char_length(name) between 2 and 120),
  category public.place_category not null,
  location extensions.geography(Point, 4326) not null,
  address text check (char_length(address) <= 300),
  city text check (char_length(city) <= 120),
  country_code char(2) check (country_code ~ '^[A-Z]{2}$'),
  timezone text not null default 'Europe/Paris',
  wudu public.wudu_type not null default 'unknown',
  women_section public.women_type not null default 'unknown',
  capacity public.capacity_type not null default 'unknown',
  hours_type public.hours_type not null default 'unknown',
  -- { "fr": "...", "tr": "...", "en": "..." }, each <= 500 chars
  directions jsonb check (
    directions is null or (
      jsonb_typeof(directions) = 'object'
      and directions - array['fr', 'tr', 'en'] = '{}'::jsonb
      and char_length(coalesce(directions ->> 'fr', '')) <= 500
      and char_length(coalesce(directions ->> 'tr', '')) <= 500
      and char_length(coalesce(directions ->> 'en', '')) <= 500
    )
  ),
  notes text check (char_length(notes) <= 1000),
  status public.place_status not null default 'unverified',
  confirm_count int not null default 0,
  last_confirmed_at timestamptz,
  created_by uuid references public.profiles on delete set null,
  avg_cleanliness numeric(2, 1),
  avg_accessibility numeric(2, 1),
  avg_safety numeric(2, 1),
  rating_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index places_location_idx on public.places using gist (location);
create index places_status_idx on public.places (status);
create index places_category_idx on public.places (category);

create or replace function public.places_set_slug()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.name is distinct from old.name then
    new.slug := public.slugify(new.name);
  end if;
  return new;
end;
$$;

create trigger places_set_slug
  before insert or update on public.places
  for each row execute function public.places_set_slug();

create trigger places_set_updated_at
  before update on public.places
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- place_hours (used when hours_type = 'custom')
-- weekday: 0 = Monday … 6 = Sunday. No row for a weekday = closed that day.
-- closes < opens means the range runs past midnight.
-- ---------------------------------------------------------------------------
create table public.place_hours (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens time not null,
  closes time not null,
  created_at timestamptz not null default now(),
  check (opens <> closes)
);
create index place_hours_place_idx on public.place_hours (place_id);

-- ---------------------------------------------------------------------------
-- Community feedback tables
-- ---------------------------------------------------------------------------
create table public.confirmations (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  is_still_valid boolean not null,
  created_at timestamptz not null default now()
);
-- The "once per 30 days" rule is enforced by confirm_place() (phase 3).
create index confirmations_place_user_idx on public.confirmations (place_id, user_id, created_at desc);

create table public.ratings (
  place_id uuid not null references public.places on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  cleanliness smallint check (cleanliness between 1 and 5),
  accessibility smallint check (accessibility between 1 and 5),
  safety smallint check (safety between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (place_id, user_id)
);

create trigger ratings_set_updated_at
  before update on public.ratings
  for each row execute function public.set_updated_at();

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places on delete cascade,
  user_id uuid references public.profiles on delete set null,
  storage_path text not null,
  width int check (width > 0),
  height int check (height > 0),
  status public.moderation_status not null default 'pending',
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now()
);
create index photos_place_idx on public.photos (place_id, status);

create table public.edit_suggestions (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places on delete cascade,
  user_id uuid references public.profiles on delete set null,
  changes jsonb not null check (jsonb_typeof(changes) = 'object'),
  status public.moderation_status not null default 'pending',
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index edit_suggestions_place_idx on public.edit_suggestions (place_id, status);

create table public.place_revisions (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places on delete cascade,
  changed_by uuid references public.profiles on delete set null,
  before jsonb,
  after jsonb,
  source text not null check (source in ('create', 'trusted_edit', 'suggestion_approved', 'moderator')),
  created_at timestamptz not null default now()
);
create index place_revisions_place_idx on public.place_revisions (place_id, created_at desc);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  place_id uuid references public.places on delete cascade,
  photo_id uuid references public.photos on delete cascade,
  user_id uuid references public.profiles on delete set null,
  reason public.report_reason not null,
  details text check (char_length(details) <= 1000),
  status public.moderation_status not null default 'pending',
  resolved_by uuid references public.profiles on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (place_id is not null or photo_id is not null)
);
create index reports_place_idx on public.reports (place_id, status);

-- Every moderation action (SPEC 8.7).
create table public.moderation_log (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid references public.profiles on delete set null,
  action text not null,
  target_table text not null,
  target_id uuid not null,
  details jsonb,
  created_at timestamptz not null default now()
);
create index moderation_log_target_idx on public.moderation_log (target_table, target_id);

-- ---------------------------------------------------------------------------
-- Role helpers used by RLS policies.
-- SECURITY DEFINER so policies can read profiles without recursive RLS checks.
-- ---------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_user_role() = 'admin', false);
$$;

-- True when the current user moderates a region containing this point (admins: always).
create or replace function public.is_moderator_at(point extensions.geography)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1
    from public.moderator_regions_users mru
    join public.moderator_regions r on r.id = mru.region_id
    join public.profiles p on p.id = mru.user_id
    where mru.user_id = (select auth.uid())
      and p.role = 'moderator'
      and extensions.st_covers(r.area, point)
  );
$$;

create or replace function public.is_moderator_for_place(target_place_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select public.is_moderator_at(location) from public.places where id = target_place_id),
    false
  );
$$;

create or replace function public.is_not_muted()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and (muted_until is null or muted_until < now())
  );
$$;
