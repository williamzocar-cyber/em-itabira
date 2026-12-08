-- Em Itabira (2026-12-08): turn Sabil (prayer rooms) into a map of shops and
-- services in Itabira, MG, Brazil.
--
-- * place_category becomes the 20 Em Itabira categories. ALTER TYPE ... ADD
--   VALUE cannot run inside a transaction (and Supabase runs migrations in
--   one), so the enum is recreated: old values are mapped to the closest new
--   ones (mosque/musalla/rest_area/transport_hub/university_school/
--   multifaith_room/other -> outro, restaurant_cafe -> restaurante,
--   shop_mall -> loja_geral, workplace -> servicos_gerais,
--   hospital -> clinica_saude). No rows are deleted.
-- * New contact fields on places: whatsapp, telefone, instagram, website,
--   delivery, cnpj, faixa_preco, bairro, cep.
-- * Default timezone Europe/Paris -> America/Sao_Paulo.
-- * profiles.preferred_locale default fr -> pt-BR (pt-BR/fr/tr/en).
-- * directions gains the "pt-BR" key.
-- * wudu / women_section / capacity stay in the table (old migrations and
--   revisions reference them) but are no longer written or read by the app:
--   every RPC below is recreated without them.
-- * Read RPCs, create_place, admin_import_places, clean/apply_place_changes
--   and city_places are recreated with the new category type and fields.
--   Functions whose signature changes are dropped first (CREATE OR REPLACE
--   cannot change a return type).

-- ---------------------------------------------------------------------------
-- 1. Drop RPCs whose signature mentions place_category or the removed fields
--    (dependents first: the bbox/list functions call place_matches).
-- ---------------------------------------------------------------------------
drop function if exists public.places_in_bbox(double precision, double precision, double precision, double precision, public.place_category[], jsonb);
drop function if exists public.nearby_places(double precision, double precision, int, int, public.place_category[], jsonb);
drop function if exists public.place_matches(public.places, public.place_category[], jsonb);
drop function if exists public.place_detail(uuid);
drop function if exists public.search_places(text, int);
drop function if exists public.nearby_duplicates(double precision, double precision, public.place_category);
drop function if exists public.city_places(text);
drop function if exists public.edit_place(uuid, jsonb);
drop function if exists public.apply_place_changes(uuid, jsonb, uuid, text);
drop function if exists public.clean_place_changes(jsonb);
drop function if exists public.create_place(jsonb);
drop function if exists public.admin_import_places(jsonb, boolean);

-- ---------------------------------------------------------------------------
-- 2. Recreate the place_category enum with the Em Itabira categories.
-- ---------------------------------------------------------------------------
alter type public.place_category rename to place_category_old;

create type public.place_category as enum (
  'restaurante', 'lanchonete', 'padaria', 'mercado_supermercado', 'farmacia',
  'clinica_saude', 'pet', 'oficina_mecanica', 'salao_beleza', 'construcao',
  'eletricista', 'encanador', 'diarista_limpeza', 'hotel_pousada', 'banco',
  'academia', 'loja_roupas', 'loja_geral', 'servicos_gerais', 'outro'
);

alter table public.places
  alter column category type public.place_category
  using (
    case category::text
      when 'restaurant_cafe' then 'restaurante'
      when 'shop_mall' then 'loja_geral'
      when 'workplace' then 'servicos_gerais'
      when 'hospital' then 'clinica_saude'
      else 'outro'
    end::public.place_category
  );

drop type public.place_category_old;

-- ---------------------------------------------------------------------------
-- 3. New contact fields on places.
-- ---------------------------------------------------------------------------
alter table public.places
  add column if not exists whatsapp text check (char_length(whatsapp) <= 20),
  add column if not exists telefone text check (char_length(telefone) <= 20),
  add column if not exists instagram text check (char_length(instagram) <= 60),
  add column if not exists website text check (char_length(website) <= 300),
  add column if not exists delivery boolean not null default false,
  add column if not exists cnpj text check (cnpj is null or cnpj ~ '^[0-9]{14}$'),
  add column if not exists faixa_preco text check (faixa_preco is null or faixa_preco in ('$', '$$', '$$$')),
  add column if not exists bairro text check (char_length(bairro) <= 120),
  add column if not exists cep text check (cep is null or cep ~ '^[0-9]{8}$');

-- ---------------------------------------------------------------------------
-- 4. Timezone: America/Sao_Paulo (UTC-3, no daylight saving).
-- ---------------------------------------------------------------------------
alter table public.places
  alter column timezone set default 'America/Sao_Paulo';

update public.places
  set timezone = 'America/Sao_Paulo'
  where timezone = 'Europe/Paris';

-- ---------------------------------------------------------------------------
-- 5. Preferred locale: pt-BR first (pt-BR/fr/tr/en).
-- ---------------------------------------------------------------------------
alter table public.profiles
  drop constraint if exists profiles_preferred_locale_check,
  add constraint profiles_preferred_locale_check
    check (preferred_locale in ('pt-BR', 'fr', 'tr', 'en')),
  alter column preferred_locale set default 'pt-BR';

update public.profiles
  set preferred_locale = 'pt-BR'
  where preferred_locale = 'fr';

-- ---------------------------------------------------------------------------
-- 6. directions gains the "pt-BR" key.
-- ---------------------------------------------------------------------------
alter table public.places
  drop constraint if exists places_directions_check,
  add constraint places_directions_check check (
    directions is null or (
      jsonb_typeof(directions) = 'object'
      and directions - array['pt-BR', 'fr', 'tr', 'en'] = '{}'::jsonb
      and char_length(coalesce(directions ->> 'pt-BR', '')) <= 500
      and char_length(coalesce(directions ->> 'fr', '')) <= 500
      and char_length(coalesce(directions ->> 'tr', '')) <= 500
      and char_length(coalesce(directions ->> 'en', '')) <= 500
    )
  );

-- No links in user text (spam): now also checks the pt-BR directions.
create or replace function public.places_reject_links()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.contains_link(new.name)
     or public.contains_link(new.address)
     or public.contains_link(new.notes)
     or public.contains_link(new.directions ->> 'pt-BR')
     or public.contains_link(new.directions ->> 'fr')
     or public.contains_link(new.directions ->> 'tr')
     or public.contains_link(new.directions ->> 'en') then
    raise exception 'contains_link' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Read-side RPCs (no wudu / women_section / capacity anymore).
-- ---------------------------------------------------------------------------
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
    p.status,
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
    p.status,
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
-- Moderators also open hidden places, so they can check and un-hide them.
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
    'bairro', p.bairro,
    'cep', p.cep,
    'city', p.city,
    'country_code', p.country_code,
    'timezone', p.timezone,
    'whatsapp', p.whatsapp,
    'telefone', p.telefone,
    'instagram', p.instagram,
    'website', p.website,
    'delivery', p.delivery,
    'cnpj', p.cnpj,
    'faixa_preco', p.faixa_preco,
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
  where p.id = place_detail.place_id
    and (p.status <> 'hidden' or public.is_moderator_at(p.location));
$$;

-- Possible duplicates: same category within 50 m.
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

-- Name search for the home search box (accent-insensitive via slugify).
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

-- City page: places of one city (max 1000).
create or replace function public.city_places(city_name text)
returns table (
  id uuid, slug text, name text, category public.place_category,
  lng double precision, lat double precision, status public.place_status,
  address text, bairro text
)
language sql
stable
set search_path = ''
as $$
  select p.id, p.slug, p.name, p.category,
         extensions.st_x(p.location::extensions.geometry),
         extensions.st_y(p.location::extensions.geometry),
         p.status, p.address, p.bairro
  from public.places p
  where p.status not in ('hidden', 'closed')
    and lower(trim(p.city)) = lower(trim(city_name))
  order by p.category, p.name
  limit 1000;
$$;

grant execute on function public.places_in_bbox(double precision, double precision, double precision, double precision, public.place_category[], jsonb) to anon, authenticated;
grant execute on function public.nearby_places(double precision, double precision, int, int, public.place_category[], jsonb) to anon, authenticated;
grant execute on function public.place_detail(uuid) to anon, authenticated;
grant execute on function public.city_places(text) to anon, authenticated;
grant execute on function public.nearby_duplicates(double precision, double precision, public.place_category) to anon, authenticated;
grant execute on function public.search_places(text, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. create_place: the only way the app adds a place (wizard).
--    payload: { name, category, lng, lat, address?, bairro?, cep?, city?,
--    country_code?, whatsapp?, telefone?, instagram?, website?, delivery?,
--    cnpj?, faixa_preco?, hours_type?, hours?: [{weekday, opens, closes}],
--    directions?, notes?, not_private_home: true }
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

  -- Private homes are never allowed.
  if coalesce((payload ->> 'not_private_home')::boolean, false) is not true then
    raise exception 'private_home_not_confirmed' using errcode = 'P0001';
  end if;

  if lng is null or lat is null or lng not between -180 and 180 or lat not between -90 and 90 then
    raise exception 'invalid_location' using errcode = 'P0001';
  end if;

  -- No links in the contact fields either (they are links by nature, so they
  -- are stored as plain text and only rendered as links by the app).
  if public.contains_link(payload ->> 'whatsapp')
     or public.contains_link(payload ->> 'telefone')
     or public.contains_link(payload ->> 'instagram')
     or public.contains_link(payload ->> 'website') then
    raise exception 'contains_link' using errcode = 'P0001';
  end if;

  insert into public.places (
    name, category, location, address, bairro, cep, city, country_code,
    whatsapp, telefone, instagram, website, delivery, cnpj, faixa_preco,
    hours_type, directions, notes,
    created_by, confirm_count, last_confirmed_at
  ) values (
    trim(payload ->> 'name'),
    (payload ->> 'category')::public.place_category,
    extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography,
    nullif(trim(payload ->> 'address'), ''),
    nullif(trim(payload ->> 'bairro'), ''),
    nullif(regexp_replace(coalesce(payload ->> 'cep', ''), '[^0-9]', '', 'g'), ''),
    nullif(trim(payload ->> 'city'), ''),
    nullif(upper(payload ->> 'country_code'), ''),
    nullif(trim(payload ->> 'whatsapp'), ''),
    nullif(trim(payload ->> 'telefone'), ''),
    nullif(trim(payload ->> 'instagram'), ''),
    nullif(trim(payload ->> 'website'), ''),
    coalesce((payload ->> 'delivery')::boolean, false),
    nullif(regexp_replace(coalesce(payload ->> 'cnpj', ''), '[^0-9]', '', 'g'), ''),
    nullif(payload ->> 'faixa_preco', ''),
    hours_kind,
    nullif(jsonb_strip_nulls(coalesce(payload -> 'directions', '{}'::jsonb)), '{}'::jsonb),
    nullif(trim(payload ->> 'notes'), ''),
    uid,
    -- A trusted (or higher) member's own addition counts as one confirmation.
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

-- ---------------------------------------------------------------------------
-- 9. Community edits: only these fields can be edited from the app.
-- ---------------------------------------------------------------------------
create or replace function public.clean_place_changes(changes jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from jsonb_each(coalesce(changes, '{}'::jsonb))
  where key in (
    'name', 'category', 'lng', 'lat', 'address', 'bairro', 'cep', 'city',
    'whatsapp', 'telefone', 'instagram', 'website', 'delivery', 'cnpj',
    'faixa_preco', 'hours_type', 'hours', 'directions', 'notes'
  );
$$;

-- Applies changes and writes a revision (before/after) so it can be undone.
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
    bairro = case when c ? 'bairro' then nullif(trim(c ->> 'bairro'), '') else p.bairro end,
    cep = case when c ? 'cep' then nullif(regexp_replace(coalesce(c ->> 'cep', ''), '[^0-9]', '', 'g'), '') else p.cep end,
    city = case when c ? 'city' then nullif(trim(c ->> 'city'), '') else p.city end,
    whatsapp = case when c ? 'whatsapp' then nullif(trim(c ->> 'whatsapp'), '') else p.whatsapp end,
    telefone = case when c ? 'telefone' then nullif(trim(c ->> 'telefone'), '') else p.telefone end,
    instagram = case when c ? 'instagram' then nullif(trim(c ->> 'instagram'), '') else p.instagram end,
    website = case when c ? 'website' then nullif(trim(c ->> 'website'), '') else p.website end,
    delivery = case when c ? 'delivery' then (c ->> 'delivery')::boolean else p.delivery end,
    cnpj = case when c ? 'cnpj' then nullif(regexp_replace(coalesce(c ->> 'cnpj', ''), '[^0-9]', '', 'g'), '') else p.cnpj end,
    faixa_preco = case when c ? 'faixa_preco' then nullif(c ->> 'faixa_preco', '') else p.faixa_preco end,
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
     or public.contains_link(c ->> 'notes') or public.contains_link(c -> 'directions' ->> 'pt-BR')
     or public.contains_link(c -> 'directions' ->> 'fr')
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

-- ---------------------------------------------------------------------------
-- 10. Admin CSV import: new columns, faixa_preco and delivery validated.
-- ---------------------------------------------------------------------------
create or replace function public.admin_import_places(rows jsonb, dry_run boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $func$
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

        if nullif(trim(item ->> 'faixa_preco'), '') is not null
           and (item ->> 'faixa_preco') not in ('$', '$$', '$$$') then
          raise exception 'invalid_value' using errcode = 'P0001';
        end if;
        if nullif(trim(item ->> 'cep'), '') is not null
           and regexp_replace(item ->> 'cep', '[^0-9]', '', 'g') !~ '^[0-9]{8}$' then
          raise exception 'invalid_value' using errcode = 'P0001';
        end if;
        if nullif(trim(item ->> 'cnpj'), '') is not null
           and regexp_replace(item ->> 'cnpj', '[^0-9]', '', 'g') !~ '^[0-9]{14}$' then
          raise exception 'invalid_value' using errcode = 'P0001';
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

        -- Same category within 50 m, like the add wizard.
        select d.id, d.name into match_id, match_name
        from public.nearby_duplicates(lat, lng, cat) d
        limit 1;
        if match_id is not null then
          results := results || jsonb_build_object('row', row_no, 'outcome', 'duplicate', 'match', match_name);
          match_id := null;
          continue;
        end if;

        insert into public.places (
          name, category, location, address, bairro, cep, city, country_code,
          whatsapp, telefone, instagram, website, delivery, cnpj, faixa_preco,
          notes, source, osm_ref, created_by
        ) values (
          clean_name,
          cat,
          extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography,
          nullif(trim(item ->> 'address'), ''),
          nullif(trim(item ->> 'bairro'), ''),
          nullif(regexp_replace(coalesce(item ->> 'cep', ''), '[^0-9]', '', 'g'), ''),
          nullif(trim(item ->> 'city'), ''),
          nullif(upper(trim(item ->> 'country_code')), ''),
          nullif(trim(item ->> 'whatsapp'), ''),
          nullif(trim(item ->> 'telefone'), ''),
          nullif(trim(item ->> 'instagram'), ''),
          nullif(trim(item ->> 'website'), ''),
          coalesce((item ->> 'delivery')::boolean, false),
          nullif(regexp_replace(coalesce(item ->> 'cnpj', ''), '[^0-9]', '', 'g'), ''),
          nullif(trim(item ->> 'faixa_preco'), ''),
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
$func$;

revoke execute on function public.admin_import_places(jsonb, boolean) from public, anon;
grant execute on function public.admin_import_places(jsonb, boolean) to authenticated;
