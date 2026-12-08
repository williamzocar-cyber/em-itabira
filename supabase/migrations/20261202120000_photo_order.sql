-- Moderators reorder approved photos (SPEC 7: "moderator chooses the order and the cover").
-- direction: -1 = earlier, +1 = later. The cover photo is always shown first.
create or replace function public.move_photo(target_photo_id uuid, direction int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ph public.photos;
  ordered uuid[];
  i int;
  j int;
  tmp uuid;
begin
  select * into ph from public.photos where id = target_photo_id and status = 'approved';
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not public.is_moderator_for_place(ph.place_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if direction not in (-1, 1) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  select array_agg(id order by position, created_at) into ordered
  from public.photos where place_id = ph.place_id and status = 'approved';

  i := array_position(ordered, ph.id);
  j := i + direction;
  if j >= 1 and j <= cardinality(ordered) then
    tmp := ordered[i];
    ordered[i] := ordered[j];
    ordered[j] := tmp;
  end if;

  -- Renumber 1..n so positions stay unique.
  update public.photos p set position = o.n
  from unnest(ordered) with ordinality as o(id, n)
  where p.id = o.id;

  insert into public.moderation_log (moderator_id, action, target_table, target_id, details)
  values ((select auth.uid()), 'photo_moved', 'photos', ph.id, jsonb_build_object('direction', direction));
end;
$$;

revoke execute on function public.move_photo(uuid, int) from public, anon;
grant execute on function public.move_photo(uuid, int) to authenticated;

-- place_detail now also says which photo is the cover (for the moderator controls).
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
