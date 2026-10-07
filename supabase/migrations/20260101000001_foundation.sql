-- Industry Estimating — foundation
-- Works on Supabase (auth schema already present) and on plain PostgreSQL 15+
-- (a minimal auth shim is created so RLS policies behave identically).

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

-- Allow the migration/connection role to switch into `authenticated` so the
-- application server can run tenant queries under RLS.
do $$
begin
  execute format('grant authenticated to %I', current_user);
exception when others then
  raise notice 'Could not grant authenticated to %, continuing', current_user;
end $$;

create schema if not exists auth;

do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'uid'
  ) then
    execute $f$
      create function auth.uid() returns uuid
      language sql stable as $b$
        select nullif(
          coalesce(
            current_setting('request.jwt.claim.sub', true),
            (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
          ), ''
        )::uuid
      $b$
    $f$;
  end if;
end $$;

grant usage on schema auth to authenticated, anon;
grant usage on schema public to authenticated, anon, service_role;

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
