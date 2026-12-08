-- Moderation from the place card (SPEC 8.4, 8.7): moderators open any place,
-- hidden ones included, and change its status with set_place_status.
-- Visitors and members still never see hidden places.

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
  where p.id = place_detail.place_id
    -- Moderators also open hidden places, so they can check and un-hide them.
    and (p.status <> 'hidden' or public.is_moderator_at(p.location));
$$;
