-- Explicit table privileges for the API roles.
--
-- The local Supabase stack grants every new table in `public` to anon and
-- authenticated automatically. New hosted projects no longer do, so production
-- answered "permission denied" (42501) on every table read, including inside
-- SECURITY INVOKER functions such as places_in_bbox and city_pages.
-- This makes production match the local setup that the tests run against.
-- Row Level Security (enabled on every table, SPEC 5.3) still decides which
-- rows each role can see or change: these grants only open the door to RLS.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- Tables and sequences created by later migrations get the same privileges.
alter default privileges in schema public
  grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to anon, authenticated, service_role;

-- Keep the deliberate column-level limits of 20261130120100_rls_policies.sql:
-- members change only their display name and language, the role and counters
-- only change through security-definer functions, and the public view is read-only.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, preferred_locale) on public.profiles to authenticated;
revoke all on public.public_profiles from anon, authenticated;
grant select on public.public_profiles to anon, authenticated;
