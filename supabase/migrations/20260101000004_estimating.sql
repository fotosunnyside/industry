-- Clients, projects, estimates (with frozen snapshots), proposals, actuals, files.

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  first_name text,
  last_name text,
  company_name text,
  email text,
  phone text,
  project_address text,
  billing_address text,
  notes text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (coalesce(first_name, last_name, company_name) is not null)
);
create index clients_company_idx on public.clients (company_id, created_at desc);
create index clients_name_trgm_idx on public.clients using gin ((coalesce(first_name, '') || ' ' || coalesce(last_name, '') || ' ' || coalesce(company_name, '')) gin_trgm_ops);
create trigger clients_updated before update on public.clients for each row execute function set_updated_at();

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  client_id uuid references public.clients (id) on delete set null,
  name text not null,
  address_line1 text,
  city text,
  state text,
  postal_code text,
  project_type text,
  status text not null default 'ESTIMATING' check (status in (
    'LEAD', 'ESTIMATING', 'ESTIMATE_READY', 'PROPOSAL_SENT', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'LOST')),
  description text,
  source text not null default 'MANUAL' check (source in ('DESCRIPTION', 'TEMPLATE', 'MANUAL', 'PLANS', 'PHOTOS')),
  scheduled_start date,
  completed_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_company_idx on public.projects (company_id, status, created_at desc);
create index projects_client_idx on public.projects (client_id);
create index projects_name_trgm_idx on public.projects using gin (name gin_trgm_ops);
create trigger projects_updated before update on public.projects for each row execute function set_updated_at();

create table public.estimates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  estimate_number text not null,
  title text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'READY', 'SENT', 'VIEWED', 'ACCEPTED', 'DECLINED', 'WON', 'LOST')),
  description text,
  scope_interpretation jsonb,
  pricing_method text not null default 'MARKUP' check (pricing_method in ('MARKUP', 'MARGIN')),
  overhead_percent numeric(7, 3) not null default 10 check (overhead_percent between 0 and 300),
  markup_percent numeric(7, 3) not null default 15 check (markup_percent between 0 and 1000),
  margin_percent numeric(7, 3) not null default 15 check (margin_percent >= 0 and margin_percent < 100),
  tax_percent numeric(7, 3) not null default 0 check (tax_percent between 0 and 50),
  tax_basis text not null default 'SELLING_PRICE' check (tax_basis in ('SELLING_PRICE', 'MATERIALS', 'NONE')),
  totals jsonb,
  direct_cost numeric(14, 2) not null default 0,
  customer_price numeric(14, 2) not null default 0,
  incomplete_items integer not null default 0,
  uses_demo_data boolean not null default false,
  internal_notes text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, estimate_number)
);
create index estimates_company_idx on public.estimates (company_id, created_at desc);
create index estimates_project_idx on public.estimates (project_id);
create index estimates_status_idx on public.estimates (company_id, status);
create trigger estimates_updated before update on public.estimates for each row execute function set_updated_at();

create table public.estimate_sections (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  trade_key text not null,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index estimate_sections_estimate_idx on public.estimate_sections (estimate_id, display_order);

-- An assembly placed on an estimate. `snapshot` is frozen: catalog edits never change it.
create table public.estimate_assemblies (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  section_id uuid not null references public.estimate_sections (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  assembly_id uuid references public.assemblies (id) on delete set null,
  assembly_lineage_id uuid,
  assembly_code text not null,
  assembly_version integer not null,
  name text not null,
  customer_description text,
  inputs jsonb not null default '{}',
  modifier_selections jsonb not null default '{}',
  snapshot jsonb not null,
  inclusion_reason text not null,
  source text not null default 'ESTIMATOR' check (source in ('AI_SCOPE', 'KEYWORD_SCOPE', 'TEMPLATE', 'ESTIMATOR', 'REVIEW_SUGGESTION')),
  display_order integer not null default 0,
  result jsonb,
  direct_cost numeric(14, 2) not null default 0,
  selling_price numeric(14, 2) not null default 0,
  status text not null default 'INCOMPLETE' check (status in ('COMPLETE', 'INCOMPLETE')),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index estimate_assemblies_estimate_idx on public.estimate_assemblies (estimate_id, display_order);
create index estimate_assemblies_code_idx on public.estimate_assemblies (company_id, assembly_code);
create trigger estimate_assemblies_updated before update on public.estimate_assemblies for each row execute function set_updated_at();

create table public.estimate_component_snapshots (
  id uuid primary key default gen_random_uuid(),
  estimate_assembly_id uuid not null references public.estimate_assemblies (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  component_key text not null,
  name text not null,
  cost_type text not null,
  quantity_formula text not null,
  unit text not null,
  waste_percent numeric(6, 2) not null default 0,
  cost_item_id uuid references public.cost_items (id) on delete set null,
  labor_role_id uuid references public.labor_roles (id) on delete set null,
  productivity_rate_id uuid references public.productivity_rates (id) on delete set null,
  frozen_component jsonb not null,
  price_resolution jsonb,
  labor_rate_resolution jsonb,
  productivity_resolution jsonb,
  overrides jsonb not null default '{}',
  calculated_quantity numeric(16, 4),
  calculated_hours numeric(14, 4),
  calculated_cost jsonb,
  status text not null default 'INCOMPLETE',
  updated_at timestamptz not null default now(),
  unique (estimate_assembly_id, component_key)
);
create index estimate_component_snapshots_item_idx on public.estimate_component_snapshots (company_id, cost_item_id);
create trigger estimate_component_snapshots_updated before update on public.estimate_component_snapshots for each row execute function set_updated_at();

-- Free-form line items (not from an assembly).
create table public.estimate_items (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  section_id uuid not null references public.estimate_sections (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  cost_item_id uuid references public.cost_items (id) on delete set null,
  description text not null,
  cost_type text not null check (cost_type in ('MATERIAL', 'LABOR', 'EQUIPMENT', 'SUBCONTRACTOR', 'ALLOWANCE', 'OTHER')),
  quantity numeric(16, 4),
  unit text not null default 'EA',
  unit_cost numeric(14, 4),
  labor_hours numeric(14, 4),
  labor_rate numeric(10, 2),
  price_source text,
  notes text,
  display_order integer not null default 0,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index estimate_items_estimate_idx on public.estimate_items (estimate_id);
create trigger estimate_items_updated before update on public.estimate_items for each row execute function set_updated_at();

create table public.estimate_review_decisions (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  assembly_code text not null,
  decision text not null check (decision in ('DISMISSED', 'NOT_APPLICABLE', 'ADDED')),
  decided_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (estimate_id, assembly_code)
);

create table public.project_cost_overrides (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  cost_item_id uuid not null references public.cost_items (id) on delete cascade,
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),
  unit text not null,
  notes text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, cost_item_id)
);

-- ── Proposals ──
create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  client_id uuid references public.clients (id) on delete set null,
  proposal_number text not null,
  title text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'DECLINED', 'EXPIRED')),
  public_token text not null unique check (char_length(public_token) >= 32),
  intro_message text,
  scope_sections jsonb not null default '[]',
  show_line_prices boolean not null default false,
  allowances text,
  exclusions text,
  terms text,
  payment_schedule jsonb not null default '[]',
  valid_until date,
  subtotal numeric(14, 2) not null default 0,
  tax numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  selected_option_id uuid,
  sent_at timestamptz,
  viewed_at timestamptz,
  accepted_at timestamptz,
  declined_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, proposal_number)
);
create index proposals_company_idx on public.proposals (company_id, created_at desc);
create index proposals_estimate_idx on public.proposals (estimate_id);
create trigger proposals_updated before update on public.proposals for each row execute function set_updated_at();

create table public.proposal_options (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  tier text not null default 'OPTION' check (tier in ('GOOD', 'BETTER', 'BEST', 'OPTION')),
  name text not null,
  description text,
  price numeric(14, 2) not null check (price >= 0),
  is_recommended boolean not null default false,
  display_order integer not null default 0
);
create index proposal_options_proposal_idx on public.proposal_options (proposal_id);

create table public.proposal_acceptances (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  decision text not null check (decision in ('ACCEPTED', 'DECLINED')),
  signer_name text not null,
  signer_email text,
  signature_text text,
  option_id uuid references public.proposal_options (id) on delete set null,
  option_name text,
  total numeric(14, 2),
  decline_reason text,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index proposal_acceptances_proposal_idx on public.proposal_acceptances (proposal_id);

create table public.proposal_questions (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  email text,
  question text not null,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.proposal_events (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  event_type text not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index proposal_events_proposal_idx on public.proposal_events (proposal_id, created_at desc);

-- ── Files & actuals ──
create table public.uploaded_files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete cascade,
  uploaded_by uuid references public.users (id) on delete set null,
  bucket text not null,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  purpose text not null check (purpose in ('LOGO', 'PHOTO', 'PLAN', 'SCOPE', 'COST_DOCUMENT', 'IMPORT', 'OTHER')),
  project_id uuid references public.projects (id) on delete set null,
  estimate_id uuid references public.estimates (id) on delete set null,
  analysis jsonb,
  analysis_status text not null default 'NONE' check (analysis_status in ('NONE', 'PENDING', 'COMPLETE', 'UNAVAILABLE', 'FAILED')),
  created_at timestamptz not null default now()
);
create index uploaded_files_company_idx on public.uploaded_files (company_id, created_at desc);
alter table public.companies add constraint companies_logo_fk foreign key (logo_file_id) references public.uploaded_files (id) on delete set null;

create table public.historical_actual_costs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  estimate_id uuid references public.estimates (id) on delete set null,
  estimate_assembly_id uuid references public.estimate_assemblies (id) on delete set null,
  assembly_code text,
  description text not null,
  unit text,
  estimated_quantity numeric(16, 4),
  actual_quantity numeric(16, 4),
  estimated_material numeric(14, 2),
  actual_material numeric(14, 2),
  estimated_labor_hours numeric(14, 2),
  actual_labor_hours numeric(14, 2),
  estimated_labor_cost numeric(14, 2),
  actual_labor_cost numeric(14, 2),
  estimated_equipment numeric(14, 2),
  actual_equipment numeric(14, 2),
  estimated_subcontractor numeric(14, 2),
  actual_subcontractor numeric(14, 2),
  estimated_total numeric(14, 2),
  actual_total numeric(14, 2),
  notes text,
  recorded_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index historical_actual_costs_company_idx on public.historical_actual_costs (company_id, assembly_code);
create index historical_actual_costs_project_idx on public.historical_actual_costs (project_id);
create trigger historical_actual_costs_updated before update on public.historical_actual_costs for each row execute function set_updated_at();

create table public.uploaded_cost_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  file_id uuid not null references public.uploaded_files (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  actual_cost_id uuid references public.historical_actual_costs (id) on delete set null,
  document_type text not null check (document_type in ('INVOICE', 'RECEIPT', 'PURCHASE_ORDER', 'SUBCONTRACTOR_INVOICE', 'QUOTE')),
  vendor text,
  document_date date,
  amount numeric(14, 2),
  notes text,
  created_at timestamptz not null default now()
);
create index uploaded_cost_documents_project_idx on public.uploaded_cost_documents (project_id);

-- ── Catalog analytics & data operations ──
create table public.catalog_search_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete set null,
  user_id uuid references public.users (id) on delete set null,
  query text not null,
  trade_key text,
  context text not null default 'CATALOG',
  result_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index catalog_search_events_created_idx on public.catalog_search_events using brin (created_at);

create table public.catalog_missing_item_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete set null,
  user_id uuid references public.users (id) on delete set null,
  query text not null,
  normalized_query text not null,
  trade_key text,
  custom_item_created boolean not null default false,
  custom_item_id uuid references public.cost_items (id) on delete set null,
  status text not null default 'OPEN' check (status in ('OPEN', 'PLANNED', 'ADDED', 'DISMISSED')),
  created_at timestamptz not null default now()
);
create index catalog_missing_item_requests_query_idx on public.catalog_missing_item_requests (normalized_query);

create table public.data_imports (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid references public.users (id) on delete set null,
  file_name text not null,
  format text not null check (format in ('CSV', 'JSON', 'XLSX', 'MANUAL')),
  target text not null check (target in ('COST_ITEMS', 'PRICE_OBSERVATIONS', 'LABOR_RATES', 'PRODUCTIVITY')),
  source_id uuid references public.pricing_sources (id) on delete set null,
  column_mapping jsonb not null default '{}',
  status text not null default 'UPLOADED' check (status in ('UPLOADED', 'MAPPED', 'VALIDATED', 'IMPORTED', 'FAILED')),
  total_rows integer not null default 0,
  valid_rows integer not null default 0,
  imported_rows integer not null default 0,
  review_rows integer not null default 0,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.catalog_review_queue (
  id uuid primary key default gen_random_uuid(),
  item_type text not null check (item_type in ('IMPORT_ROW', 'PRODUCT_MATCH', 'PRICE_OBSERVATION', 'ASSEMBLY', 'ALIAS')),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED', 'MERGED')),
  import_id uuid references public.data_imports (id) on delete cascade,
  payload jsonb not null,
  issues text[] not null default '{}',
  suggested_match_id uuid references public.cost_items (id) on delete set null,
  match_score numeric(5, 4),
  resolution_notes text,
  reviewed_by uuid references public.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index catalog_review_queue_status_idx on public.catalog_review_queue (status, created_at);
