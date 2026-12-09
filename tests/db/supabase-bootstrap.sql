-- =============================================================================
-- Minimal emulation of the Supabase platform inside PGlite (PostgreSQL 17).
-- Only what our migrations and tests rely on:
--   * API roles anon / authenticated / service_role
--   * Supabase's default privileges in schema public
--   * auth.users + auth.uid() (reads the JWT claims PostgREST would set)
--   * supabase_auth_admin, Supabase Auth's own role: it owns auth.users and
--     writes it on sign-up and sign-in, and cannot see the private schema
-- This file is NOT a migration and never runs against a real Supabase project.
-- =============================================================================
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role supabase_auth_admin nologin noinherit;

grant usage on schema public to anon, authenticated, service_role;

alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create schema auth authorization supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key,
  email text unique,
  created_at timestamptz not null default now()
);
alter table auth.users owner to supabase_auth_admin;

-- Same definition as Supabase's auth.uid().
create function auth.uid() returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;

create schema extensions;
