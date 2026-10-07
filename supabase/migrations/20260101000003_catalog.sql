-- Industry Cost Catalog: units, divisions, items, provenance, observations,
-- labor, productivity, equipment, assemblies, modifiers, templates.
-- company_id IS NULL  → Industry catalog record (managed by Industry admins)
-- company_id NOT NULL → private company record (never visible to other companies)

create table public.units (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9_/]{1,12}$'),
  label text not null,
  dimension text not null check (dimension in ('count', 'area', 'length', 'volume', 'weight', 'liquid', 'time', 'lump', 'package')),
  to_base numeric,
  system text not null default 'both' check (system in ('imperial', 'metric', 'both')),
  created_at timestamptz not null default now()
);
create unique index units_industry_code_key on public.units (code) where company_id is null;
create unique index units_company_code_key on public.units (company_id, code) where company_id is not null;

create table public.catalog_divisions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  trade_key text not null,
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger catalog_divisions_updated before update on public.catalog_divisions for each row execute function set_updated_at();

create table public.catalog_categories (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.catalog_divisions (id) on delete cascade,
  code text not null unique,
  name text not null,
  description text,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index catalog_categories_division_idx on public.catalog_categories (division_id);

create table public.pricing_sources (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  name text not null,
  source_type text not null check (source_type in (
    'INDUSTRY_REFERENCE', 'MANUFACTURER', 'SUPPLIER', 'RETAIL_REFERENCE', 'PUBLIC_DATA', 'COMPANY_ENTERED',
    'CONTRACTOR_QUOTE', 'SUBCONTRACTOR_QUOTE', 'PURCHASE_ORDER', 'INVOICE', 'COMPLETED_JOB_ACTUAL',
    'EXTERNAL_PROVIDER', 'DEMO')),
  source_url text,
  publisher text,
  publication_date date,
  effective_date date,
  retrieved_at timestamptz,
  license_notes text,
  verification_status text not null default 'UNVERIFIED' check (verification_status in ('UNVERIFIED', 'VERIFIED', 'REJECTED')),
  is_demo boolean not null default false,
  notes text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pricing_sources_company_idx on public.pricing_sources (company_id);
create trigger pricing_sources_updated before update on public.pricing_sources for each row execute function set_updated_at();

create table public.cost_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  item_code text not null,
  name text not null,
  description text,
  division_id uuid references public.catalog_divisions (id) on delete set null,
  category_id uuid references public.catalog_categories (id) on delete set null,
  cost_type text not null check (cost_type in ('MATERIAL', 'LABOR', 'EQUIPMENT', 'SUBCONTRACTOR', 'ALLOWANCE', 'OTHER')),
  default_unit text not null,
  manufacturer text,
  manufacturer_part_number text,
  sku text,
  upc text,
  product_family text,
  material text,
  package_quantity numeric,
  package_unit text,
  coverage_quantity numeric,
  coverage_unit text,
  dimensions text,
  technical_metadata jsonb not null default '{}',
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'DRAFT', 'IN_REVIEW', 'DEPRECATED')),
  search_text tsvector generated always as (
    to_tsvector('english',
      coalesce(name, '') || ' ' || coalesce(description, '') || ' ' || coalesce(item_code, '') || ' ' ||
      coalesce(manufacturer, '') || ' ' || coalesce(product_family, ''))
  ) stored,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index cost_items_industry_code_key on public.cost_items (item_code) where company_id is null;
create unique index cost_items_company_code_key on public.cost_items (company_id, item_code) where company_id is not null;
create index cost_items_company_idx on public.cost_items (company_id);
create index cost_items_division_idx on public.cost_items (division_id);
create index cost_items_search_idx on public.cost_items using gin (search_text);
create index cost_items_name_trgm_idx on public.cost_items using gin (name gin_trgm_ops);
create index cost_items_mpn_idx on public.cost_items (manufacturer, manufacturer_part_number) where manufacturer_part_number is not null;
create index cost_items_upc_idx on public.cost_items (upc) where upc is not null;
create trigger cost_items_updated before update on public.cost_items for each row execute function set_updated_at();

create table public.cost_item_aliases (
  id uuid primary key default gen_random_uuid(),
  cost_item_id uuid not null references public.cost_items (id) on delete cascade,
  alias text not null,
  source text,
  created_at timestamptz not null default now()
);
create unique index cost_item_aliases_key on public.cost_item_aliases (cost_item_id, lower(alias));
create index cost_item_aliases_trgm_idx on public.cost_item_aliases using gin (alias gin_trgm_ops);

-- Append-only price observations. History is never overwritten.
create table public.pricing_observations (
  id uuid primary key default gen_random_uuid(),
  cost_item_id uuid not null references public.cost_items (id) on delete cascade,
  company_id uuid references public.companies (id) on delete cascade,
  source_id uuid references public.pricing_sources (id) on delete set null,
  source_type text not null check (source_type in (
    'INDUSTRY_REFERENCE', 'MANUFACTURER', 'SUPPLIER', 'RETAIL_REFERENCE', 'PUBLIC_DATA', 'COMPANY_ENTERED',
    'CONTRACTOR_QUOTE', 'SUBCONTRACTOR_QUOTE', 'PURCHASE_ORDER', 'INVOICE', 'COMPLETED_JOB_ACTUAL',
    'EXTERNAL_PROVIDER', 'DEMO')),
  price numeric(14, 4) not null check (price >= 0),
  unit text not null,
  currency text not null default 'USD',
  region_id uuid references public.regions (id) on delete set null,
  postal_code text,
  observed_at timestamptz not null default now(),
  effective_date date,
  expiration_date date,
  verification_status text not null default 'UNVERIFIED' check (verification_status in ('UNVERIFIED', 'VERIFIED', 'REJECTED')),
  confidence text check (confidence in ('HIGH', 'MEDIUM', 'LIMITED', 'INSUFFICIENT_DATA')),
  sample_count integer not null default 1 check (sample_count >= 1),
  is_demo boolean not null default false,
  metadata jsonb not null default '{}',
  import_id uuid,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (expiration_date is null or effective_date is null or expiration_date >= effective_date)
);
create index pricing_observations_item_idx on public.pricing_observations (cost_item_id, observed_at desc);
create index pricing_observations_company_item_idx on public.pricing_observations (company_id, cost_item_id, observed_at desc);
create index pricing_observations_region_idx on public.pricing_observations (region_id, cost_item_id);
create index pricing_observations_observed_brin on public.pricing_observations using brin (observed_at);
create index pricing_observations_source_type_idx on public.pricing_observations (source_type);

create or replace function public.protect_observation_history() returns trigger
language plpgsql as $$
begin
  if new.price is distinct from old.price
     or new.unit is distinct from old.unit
     or new.cost_item_id is distinct from old.cost_item_id
     or new.observed_at is distinct from old.observed_at
     or new.source_type is distinct from old.source_type
     or new.company_id is distinct from old.company_id then
    raise exception 'Price observations are append-only. Record a new observation instead of editing history.';
  end if;
  return new;
end $$;
create trigger pricing_observations_append_only before update on public.pricing_observations
  for each row execute function protect_observation_history();

-- Published Industry reference prices (derived from observations, versioned).
create table public.cost_item_prices (
  id uuid primary key default gen_random_uuid(),
  cost_item_id uuid not null references public.cost_items (id) on delete cascade,
  region_id uuid references public.regions (id) on delete cascade,
  price numeric(14, 4) not null check (price >= 0),
  unit text not null,
  low_price numeric(14, 4),
  high_price numeric(14, 4),
  sample_count integer not null default 0,
  basis_observation_ids uuid[] not null default '{}',
  source_type text not null default 'INDUSTRY_REFERENCE',
  is_demo boolean not null default false,
  effective_date date not null default current_date,
  superseded_at timestamptz,
  published_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index cost_item_prices_current_idx on public.cost_item_prices (cost_item_id, region_id) where superseded_at is null;

create table public.company_cost_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  cost_item_id uuid not null references public.cost_items (id) on delete cascade,
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),
  unit text not null,
  vendor text,
  vendor_sku text,
  notes text,
  updated_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, cost_item_id)
);
create index company_cost_items_updated_idx on public.company_cost_items (company_id, updated_at);
create trigger company_cost_items_updated before update on public.company_cost_items for each row execute function set_updated_at();

-- ── Labor ──
create table public.labor_roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  code text not null,
  name text not null,
  trade_key text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index labor_roles_industry_code_key on public.labor_roles (code) where company_id is null;
create unique index labor_roles_company_code_key on public.labor_roles (company_id, code) where company_id is not null;

-- Reference labor rates. Public wage statistics are REFERENCE information,
-- never equated with a company's labor cost.
create table public.labor_rates (
  id uuid primary key default gen_random_uuid(),
  labor_role_id uuid not null references public.labor_roles (id) on delete cascade,
  region_id uuid references public.regions (id) on delete cascade,
  base_wage numeric(10, 2) not null check (base_wage >= 0),
  payroll_burden_pct numeric(6, 2) not null default 0,
  workers_comp_pct numeric(6, 2) not null default 0,
  benefits_per_hour numeric(10, 2) not null default 0,
  other_burden_pct numeric(6, 2) not null default 0,
  burdened_rate numeric(10, 2) generated always as (
    round(base_wage * (1 + (payroll_burden_pct + workers_comp_pct + other_burden_pct) / 100) + benefits_per_hour, 2)
  ) stored,
  source_id uuid references public.pricing_sources (id) on delete set null,
  source_type text not null default 'PUBLIC_DATA',
  is_demo boolean not null default false,
  effective_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);
create index labor_rates_role_idx on public.labor_rates (labor_role_id, effective_date desc);

create table public.company_labor_rates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  labor_role_id uuid not null references public.labor_roles (id) on delete cascade,
  base_wage numeric(10, 2) not null check (base_wage >= 0),
  payroll_burden_pct numeric(6, 2) not null default 0,
  workers_comp_pct numeric(6, 2) not null default 0,
  benefits_per_hour numeric(10, 2) not null default 0,
  other_burden_pct numeric(6, 2) not null default 0,
  burdened_rate numeric(10, 2) generated always as (
    round(base_wage * (1 + (payroll_burden_pct + workers_comp_pct + other_burden_pct) / 100) + benefits_per_hour, 2)
  ) stored,
  effective_date date not null default current_date,
  notes text,
  updated_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, labor_role_id)
);
create trigger company_labor_rates_updated before update on public.company_labor_rates for each row execute function set_updated_at();

create table public.productivity_rates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  activity_code text not null,
  activity text not null,
  trade_key text not null,
  unit text not null,
  labor_role_id uuid references public.labor_roles (id) on delete set null,
  crew_composition jsonb not null default '[]',
  crew_size numeric(6, 2),
  production_rate numeric(14, 4),
  labor_hours_per_unit numeric(14, 6) check (labor_hours_per_unit is null or labor_hours_per_unit >= 0),
  source_id uuid references public.pricing_sources (id) on delete set null,
  source_type text not null default 'DEMO',
  region_id uuid references public.regions (id) on delete set null,
  confidence text check (confidence in ('HIGH', 'MEDIUM', 'LIMITED', 'INSUFFICIENT_DATA')),
  is_demo boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index productivity_rates_industry_code_key on public.productivity_rates (activity_code) where company_id is null;
create unique index productivity_rates_company_code_key on public.productivity_rates (company_id, activity_code) where company_id is not null;
create trigger productivity_rates_updated before update on public.productivity_rates for each row execute function set_updated_at();

create table public.company_productivity_rates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  productivity_rate_id uuid not null references public.productivity_rates (id) on delete cascade,
  labor_hours_per_unit numeric(14, 6) not null check (labor_hours_per_unit >= 0),
  crew_composition jsonb,
  notes text,
  updated_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, productivity_rate_id)
);
create trigger company_productivity_rates_updated before update on public.company_productivity_rates for each row execute function set_updated_at();

-- ── Equipment ──
create table public.equipment_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  category text,
  default_unit text not null default 'DAY',
  operator_required boolean not null default false,
  cost_item_id uuid references public.cost_items (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index equipment_items_industry_code_key on public.equipment_items (code) where company_id is null;
create unique index equipment_items_company_code_key on public.equipment_items (company_id, code) where company_id is not null;

create table public.equipment_rates (
  id uuid primary key default gen_random_uuid(),
  equipment_item_id uuid not null references public.equipment_items (id) on delete cascade,
  company_id uuid references public.companies (id) on delete cascade,
  rate numeric(12, 2) not null check (rate >= 0),
  unit text not null,
  source_id uuid references public.pricing_sources (id) on delete set null,
  source_type text not null default 'SUPPLIER',
  region_id uuid references public.regions (id) on delete set null,
  is_demo boolean not null default false,
  effective_date date not null default current_date,
  created_at timestamptz not null default now()
);
create index equipment_rates_item_idx on public.equipment_rates (equipment_item_id, effective_date desc);

create table public.regional_cost_factors (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id) on delete cascade,
  division_id uuid references public.catalog_divisions (id) on delete cascade,
  material_factor numeric(6, 4) not null default 1,
  labor_factor numeric(6, 4) not null default 1,
  equipment_factor numeric(6, 4) not null default 1,
  source_id uuid references public.pricing_sources (id) on delete set null,
  is_demo boolean not null default false,
  effective_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);
create index regional_cost_factors_region_idx on public.regional_cost_factors (region_id);

-- ── Assemblies ──
create table public.assemblies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  lineage_id uuid not null default gen_random_uuid(),
  version integer not null default 1 check (version >= 1),
  code text not null,
  name text not null,
  description text,
  division_id uuid references public.catalog_divisions (id) on delete set null,
  category_id uuid references public.catalog_categories (id) on delete set null,
  trade_key text not null,
  estimate_unit text not null,
  primary_input text not null,
  inputs jsonb not null default '[]',
  derived jsonb not null default '[]',
  tags text[] not null default '{}',
  status text not null default 'DRAFT' check (status in ('DRAFT', 'IN_REVIEW', 'VERIFIED', 'PUBLISHED', 'DEPRECATED')),
  is_current boolean not null default true,
  source_assembly_id uuid references public.assemblies (id) on delete set null,
  notes text,
  search_text tsvector generated always as (
    to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, '') || ' ' || coalesce(code, '') || ' ' || coalesce(trade_key, ''))
  ) stored,
  created_by uuid references public.users (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lineage_id, version)
);
create unique index assemblies_industry_code_key on public.assemblies (code) where company_id is null and is_current;
create unique index assemblies_company_code_key on public.assemblies (company_id, code) where company_id is not null and is_current;
create index assemblies_company_idx on public.assemblies (company_id, trade_key);
create index assemblies_lineage_idx on public.assemblies (lineage_id, version desc);
create index assemblies_status_idx on public.assemblies (status);
create index assemblies_search_idx on public.assemblies using gin (search_text);
create index assemblies_name_trgm_idx on public.assemblies using gin (name gin_trgm_ops);
create trigger assemblies_updated before update on public.assemblies for each row execute function set_updated_at();

create table public.assembly_components (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references public.assemblies (id) on delete cascade,
  component_key text not null check (component_key ~ '^[a-z0-9_]{1,48}$'),
  display_order integer not null default 0,
  name text not null,
  cost_type text not null check (cost_type in ('MATERIAL', 'LABOR', 'EQUIPMENT', 'SUBCONTRACTOR', 'ALLOWANCE', 'OTHER')),
  cost_item_id uuid references public.cost_items (id) on delete set null,
  labor_role_id uuid references public.labor_roles (id) on delete set null,
  productivity_rate_id uuid references public.productivity_rates (id) on delete set null,
  equipment_item_id uuid references public.equipment_items (id) on delete set null,
  sub_assembly_lineage_id uuid,
  sub_assembly_inputs jsonb,
  quantity_formula text not null check (char_length(quantity_formula) <= 500),
  unit text not null,
  waste_percent numeric(6, 2) not null default 0 check (waste_percent between 0 and 100),
  apply_waste_to_labor boolean not null default false,
  round_up boolean not null default false,
  is_optional boolean not null default false,
  default_enabled boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  unique (assembly_id, component_key)
);
create index assembly_components_assembly_idx on public.assembly_components (assembly_id, display_order);
create index assembly_components_item_idx on public.assembly_components (cost_item_id);
create index assembly_components_sub_idx on public.assembly_components (sub_assembly_lineage_id) where sub_assembly_lineage_id is not null;

create table public.assembly_modifiers (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references public.assemblies (id) on delete cascade,
  modifier_key text not null check (modifier_key ~ '^[a-z0-9_]{1,48}$'),
  label text not null,
  description text,
  display_order integer not null default 0,
  unique (assembly_id, modifier_key)
);

create table public.modifier_options (
  id uuid primary key default gen_random_uuid(),
  modifier_id uuid not null references public.assembly_modifiers (id) on delete cascade,
  option_key text not null check (option_key ~ '^[a-z0-9_]{1,48}$'),
  label text not null,
  is_default boolean not null default false,
  effects jsonb not null default '[]',
  display_order integer not null default 0,
  unique (modifier_id, option_key)
);

create table public.company_assemblies (
  company_id uuid not null references public.companies (id) on delete cascade,
  assembly_lineage_id uuid not null,
  is_favorite boolean not null default false,
  usage_count integer not null default 0,
  last_used_at timestamptz,
  primary key (company_id, assembly_lineage_id)
);

-- ── Templates & review rules ──
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  name text not null,
  description text,
  trade_key text not null,
  project_type text,
  sample_description text,
  display_order integer not null default 0,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index templates_company_idx on public.templates (company_id, trade_key);
create index templates_name_trgm_idx on public.templates using gin (name gin_trgm_ops);
create trigger templates_updated before update on public.templates for each row execute function set_updated_at();

create table public.template_sections (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.templates (id) on delete cascade,
  name text not null,
  trade_key text not null,
  display_order integer not null default 0
);
create index template_sections_template_idx on public.template_sections (template_id);

create table public.template_items (
  id uuid primary key default gen_random_uuid(),
  template_section_id uuid not null references public.template_sections (id) on delete cascade,
  assembly_code text not null,
  default_inputs jsonb not null default '{}',
  modifier_selections jsonb not null default '{}',
  notes text,
  display_order integer not null default 0
);
create index template_items_section_idx on public.template_items (template_section_id);

create table public.scope_review_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  trigger_assembly_codes text[] not null default '{}',
  trigger_trades text[] not null default '{}',
  suggest_assembly_code text not null,
  suggest_label text not null,
  reason text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index scope_review_rules_triggers_idx on public.scope_review_rules using gin (trigger_assembly_codes);
