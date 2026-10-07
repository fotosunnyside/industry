-- Users, companies, membership, settings, subscriptions, activity

create table public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index users_email_key on public.users (lower(email));
create trigger users_updated before update on public.users for each row execute function set_updated_at();

-- When running on Supabase, public.users mirrors auth.users.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    alter table public.users add constraint users_auth_fk foreign key (id) references auth.users (id) on delete cascade;
  end if;
end $$;

-- Local (non-Supabase) password authentication. Never readable through RLS.
create table public.local_credentials (
  user_id uuid primary key references public.users (id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

create table public.auth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  purpose text not null check (purpose in ('PASSWORD_RESET', 'EMAIL_VERIFY')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.platform_admins (
  user_id uuid primary key references public.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.regions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  kind text not null default 'STATE' check (kind in ('NATIONAL', 'STATE', 'METRO', 'CUSTOM')),
  country text not null default 'US',
  parent_id uuid references public.regions (id) on delete set null,
  postal_prefixes text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index regions_postal_prefixes_idx on public.regions using gin (postal_prefixes);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_file_id uuid,
  phone text,
  email text,
  website text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  postal_code text,
  country text not null default 'US',
  license_number text,
  accent_color text not null default '#F5B700' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  proposal_footer text,
  default_terms text,
  service_radius_miles integer check (service_radius_miles is null or service_radius_miles between 0 and 1000),
  region_id uuid references public.regions (id) on delete set null,
  unit_system text not null default 'imperial' check (unit_system in ('imperial', 'metric')),
  trades text[] not null default '{}',
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger companies_updated before update on public.companies for each row execute function set_updated_at();

create table public.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  role text not null check (role in ('OWNER', 'ADMIN', 'ESTIMATOR', 'VIEWER')),
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);
create index company_members_user_idx on public.company_members (user_id);

create table public.company_invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  email text not null,
  role text not null check (role in ('ADMIN', 'ESTIMATOR', 'VIEWER')),
  token_hash text not null unique,
  invited_by uuid references public.users (id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index company_invitations_company_idx on public.company_invitations (company_id);

create table public.company_settings (
  company_id uuid primary key references public.companies (id) on delete cascade,
  overhead_percent numeric(7, 3) not null default 10 check (overhead_percent between 0 and 300),
  pricing_method text not null default 'MARKUP' check (pricing_method in ('MARKUP', 'MARGIN')),
  markup_percent numeric(7, 3) not null default 15 check (markup_percent between 0 and 1000),
  margin_percent numeric(7, 3) not null default 15 check (margin_percent >= 0 and margin_percent < 100),
  tax_percent numeric(7, 3) not null default 0 check (tax_percent between 0 and 50),
  tax_basis text not null default 'SELLING_PRICE' check (tax_basis in ('SELLING_PRICE', 'MATERIALS', 'NONE')),
  allow_demo_pricing boolean not null default true,
  price_tier_order text[],
  supplier_max_age_days integer not null default 180,
  actual_max_age_days integer not null default 365,
  proposal_validity_days integer not null default 30,
  default_payment_schedule jsonb not null default '[{"label":"Deposit due at signing","percent":30},{"label":"Progress payment","percent":40},{"label":"Due at completion","percent":30}]',
  default_exclusions text,
  estimate_number_prefix text not null default 'E-',
  next_estimate_number integer not null default 1001,
  proposal_number_prefix text not null default 'P-',
  next_proposal_number integer not null default 1001,
  data_contribution_opt_in boolean not null default false,
  data_contribution_updated_at timestamptz,
  data_contribution_updated_by uuid references public.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create trigger company_settings_updated before update on public.company_settings for each row execute function set_updated_at();

-- History of data-contribution consent decisions (never contributed without opt-in).
create table public.data_contribution_consents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  granted boolean not null,
  scope text[] not null default '{}',
  granted_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index data_contribution_consents_company_idx on public.data_contribution_consents (company_id, created_at desc);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies (id) on delete cascade,
  plan text not null default 'FREE' check (plan in ('FREE', 'SOLO', 'PRO', 'COMPANY')),
  billing_interval text not null default 'MONTHLY' check (billing_interval in ('MONTHLY', 'YEARLY')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELED', 'INCOMPLETE')),
  provider text not null default 'DEVELOPMENT' check (provider in ('STRIPE', 'DEVELOPMENT')),
  stripe_customer_id text,
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger subscriptions_updated before update on public.subscriptions for each row execute function set_updated_at();

create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  user_id uuid references public.users (id) on delete set null,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  summary text not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_log_company_idx on public.activity_log (company_id, created_at desc);

-- ── Authorization helpers (SECURITY DEFINER so policies don't recurse) ──

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

create or replace function public.is_company_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select cid is not null and exists (
    select 1 from public.company_members where company_id = cid and user_id = auth.uid()
  )
$$;

create or replace function public.has_company_role(cid uuid, roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select cid is not null and exists (
    select 1 from public.company_members where company_id = cid and user_id = auth.uid() and role = any (roles)
  )
$$;

create or replace function public.can_edit_company(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_company_role(cid, array['OWNER', 'ADMIN', 'ESTIMATOR'])
$$;

create or replace function public.can_admin_company(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_company_role(cid, array['OWNER', 'ADMIN'])
$$;
