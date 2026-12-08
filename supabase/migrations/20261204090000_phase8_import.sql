-- Phase 8: real data. OpenStreetMap import and admin CSV import (SPEC 14, Faz 8; 16.2 ODbL).

-- ---------------------------------------------------------------------------
-- Where a place came from. Imported places have no human author (created_by null).
-- osm_ref is the OpenStreetMap object, e.g. "node/123", used to skip re-imports
-- and to link back to the source (ODbL attribution).
-- ---------------------------------------------------------------------------
alter table public.places
  add column source text not null default 'community'
    check (source in ('community', 'osm', 'csv')),
  add column osm_ref text
    check (osm_ref ~ '^(node|way|relation)/[0-9]+$');

create unique index places_osm_ref_idx on public.places (osm_ref) where osm_ref is not null;

alter table public.place_revisions drop constraint place_revisions_source_check;
alter table public.place_revisions add constraint place_revisions_source_check
  check (source in ('create', 'trusted_edit', 'suggestion_approved', 'moderator', 'import'));

-- Members only add community places; imports go through admin_import_places.
drop policy "places: signed-in, non-muted members can add" on public.places;
create policy "places: signed-in, non-muted members can add"
  on public.places for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and status = 'unverified'
    and confirm_count = 0
    and source = 'community'
    and osm_ref is null
    and public.is_not_muted()
  );

-- The daily limit is for members adding places by hand, not for admin imports.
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
  if uid is null or new.source <> 'community' then
    return new; -- service role, seed, migrations, admin imports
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

create or replace function public.places_log_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.place_revisions (place_id, changed_by, before, after, source)
  values (
    new.id, new.created_by, null, to_jsonb(new) - 'location',
    case when new.source = 'community' then 'create' else 'import' end
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_import_places: bulk add from the admin CSV screen (SPEC 14, Faz 8).
-- rows: [{ name, category, lat, lng, address?, city?, country_code?, wudu?,
--          women_section?, capacity?, notes?, osm_ref? }], at most 500.
-- Returns one result per row, in order:
--   { row, outcome: 'added' | 'exists' | 'duplicate' | 'invalid', reason?, match?, id? }
-- With dry_run (the default) nothing is saved, but the results are the same as a
-- real run, including duplicates inside the file itself.
-- ---------------------------------------------------------------------------
create or replace function public.admin_import_places(rows jsonb, dry_run boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  results jsonb := '[]'::jsonb;
  item jsonb;
  row_no int := 0;
  lat double precision;
  lng double precision;
  cat public.place_category;
  ref text;
  clean_name text;
  match_id uuid;
  match_name text;
  new_id uuid;
begin
  perform public.require_admin();
  if rows is null or jsonb_typeof(rows) <> 'array' then
    raise exception 'invalid_rows' using errcode = 'P0001';
  end if;
  if jsonb_array_length(rows) > 500 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;

  begin
    for item in select value from jsonb_array_elements(rows) loop
      row_no := row_no + 1;
      begin
        if jsonb_typeof(item) <> 'object' then
          raise exception 'invalid_value' using errcode = 'P0001';
        end if;

        clean_name := trim(item ->> 'name');
        if clean_name is null or char_length(clean_name) not between 2 and 120 then
          raise exception 'invalid_name' using errcode = 'P0001';
        end if;

        if not coalesce(item ->> 'category', '') = any (enum_range(null::public.place_category)::text[]) then
          raise exception 'invalid_category' using errcode = 'P0001';
        end if;
        cat := (item ->> 'category')::public.place_category;

        if coalesce(item ->> 'lat', '') !~ '^-?[0-9]+(\.[0-9]+)?$'
           or coalesce(item ->> 'lng', '') !~ '^-?[0-9]+(\.[0-9]+)?$' then
          raise exception 'invalid_location' using errcode = 'P0001';
        end if;
        lat := (item ->> 'lat')::double precision;
        lng := (item ->> 'lng')::double precision;
        if lat not between -90 and 90 or lng not between -180 and 180 then
          raise exception 'invalid_location' using errcode = 'P0001';
        end if;

        ref := nullif(trim(item ->> 'osm_ref'), '');
        if ref is not null and ref !~ '^(node|way|relation)/[0-9]+$' then
          raise exception 'invalid_osm_ref' using errcode = 'P0001';
        end if;

        -- Already imported from OpenStreetMap (hidden places too: a moderator hid it on purpose).
        if ref is not null then
          select p.id, p.name into match_id, match_name from public.places p where p.osm_ref = ref;
          if match_id is not null then
            results := results || jsonb_build_object('row', row_no, 'outcome', 'exists', 'match', match_name);
            match_id := null;
            continue;
          end if;
        end if;

        -- Same category within 50 m, like the add wizard (SPEC 6.1).
        select d.id, d.name into match_id, match_name
        from public.nearby_duplicates(lat, lng, cat) d
        limit 1;
        if match_id is not null then
          results := results || jsonb_build_object('row', row_no, 'outcome', 'duplicate', 'match', match_name);
          match_id := null;
          continue;
        end if;

        insert into public.places (
          name, category, location, address, city, country_code,
          wudu, women_section, capacity, notes, source, osm_ref, created_by
        ) values (
          clean_name,
          cat,
          extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography,
          nullif(trim(item ->> 'address'), ''),
          nullif(trim(item ->> 'city'), ''),
          nullif(upper(trim(item ->> 'country_code')), ''),
          coalesce(nullif(item ->> 'wudu', ''), 'unknown')::public.wudu_type,
          coalesce(nullif(item ->> 'women_section', ''), 'unknown')::public.women_type,
          coalesce(nullif(item ->> 'capacity', ''), 'unknown')::public.capacity_type,
          nullif(trim(item ->> 'notes'), ''),
          case when ref is null then 'csv' else 'osm' end,
          ref,
          null
        )
        returning id into new_id;

        insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
        values (
          (select auth.uid()), 'place_imported', 'places', new_id,
          jsonb_build_object('osm_ref', ref)
        );

        results := results || jsonb_build_object('row', row_no, 'outcome', 'added', 'id', new_id);
      exception when others then
        results := results || jsonb_build_object(
          'row', row_no, 'outcome', 'invalid',
          'reason', case
            when sqlstate = 'P0001' then sqlerrm
            else 'invalid_value'
          end
        );
      end;
    end loop;

    if dry_run then
      -- Undo everything written above; the results stay.
      raise exception 'dry_run' using errcode = 'SB001';
    end if;
  exception when sqlstate 'SB001' then
    null;
  end;

  return results;
end;
$$;

revoke execute on function public.admin_import_places(jsonb, boolean) from public, anon;
grant execute on function public.admin_import_places(jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- place_detail: same as before, plus source and osm_ref (ODbL attribution on the card).
-- ---------------------------------------------------------------------------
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
    'source', p.source,
    'osm_ref', p.osm_ref,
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
          'id', ph.id, 'storage_path', ph.storage_path, 'thumb_path', ph.thumb_path, 'is_cover', ph.is_cover,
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
