-- Invoice and receipt capture.
-- Contractors upload supplier invoices; confirmed lines become the company's own
-- price observations (source INVOICE, the "Company actual cost" tier). Vendor wording
-- is remembered per company so the next invoice from the same vendor matches itself.

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  file_id uuid references public.uploaded_files (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  document_type text not null default 'INVOICE' check (document_type in ('INVOICE', 'RECEIPT', 'PURCHASE_ORDER', 'QUOTE')),
  vendor text,
  invoice_number text,
  invoice_date date,
  subtotal numeric(14, 2),
  tax numeric(14, 2),
  total numeric(14, 2),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'CONFIRMED')),
  extraction_status text not null default 'NONE' check (extraction_status in ('NONE', 'COMPLETE', 'UNAVAILABLE', 'FAILED')),
  extraction_notes text,
  created_by uuid references public.users (id) on delete set null,
  confirmed_by uuid references public.users (id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invoices_company_idx on public.invoices (company_id, created_at desc);
create trigger invoices_updated_at before update on public.invoices for each row execute function set_updated_at();

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  line_no integer not null,
  description text not null,
  sku text,
  quantity numeric(16, 4),
  unit text,
  unit_price numeric(14, 4) check (unit_price is null or unit_price >= 0),
  extended numeric(14, 2),
  cost_item_id uuid references public.cost_items (id) on delete set null,
  match_method text check (match_method in ('VENDOR_MAPPING', 'SKU', 'EXACT', 'FUZZY', 'MANUAL', 'NEW_ITEM')),
  match_score numeric(5, 4),
  decision text not null default 'PENDING' check (decision in ('PENDING', 'USE', 'SKIP')),
  update_saved_cost boolean not null default false,
  observation_id uuid references public.pricing_observations (id) on delete set null,
  unique (invoice_id, line_no)
);
create index invoice_lines_invoice_idx on public.invoice_lines (invoice_id);

create table public.company_item_mappings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  vendor_key text not null,
  description_key text not null,
  cost_item_id uuid not null references public.cost_items (id) on delete cascade,
  uses integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (company_id, vendor_key, description_key)
);

-- Industry prices published from the anonymized contributor network (audit trail).
create table public.contribution_publications (
  id uuid primary key default gen_random_uuid(),
  cost_item_id uuid not null references public.cost_items (id) on delete cascade,
  region_id uuid references public.regions (id) on delete set null,
  observation_id uuid references public.pricing_observations (id) on delete set null,
  unit text not null,
  companies integer not null check (companies >= 3),
  observations integer not null,
  median numeric(14, 4) not null,
  p25 numeric(14, 4),
  p75 numeric(14, 4),
  window_start date not null,
  window_end date not null,
  published_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.company_item_mappings enable row level security;
alter table public.contribution_publications enable row level security;
grant select, insert, update, delete on public.invoices, public.invoice_lines, public.company_item_mappings, public.contribution_publications to authenticated;

do $$
declare t text;
begin
  foreach t in array array['invoices', 'invoice_lines', 'company_item_mappings'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_company_member(company_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_edit_company(company_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_edit_company(company_id)) with check (public.can_edit_company(company_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_edit_company(company_id))', t || '_delete', t);
  end loop;
end $$;
create policy contribution_publications_admin on public.contribution_publications for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

alter table public.uploaded_files drop constraint if exists uploaded_files_purpose_check;
alter table public.uploaded_files add constraint uploaded_files_purpose_check
  check (purpose in ('LOGO', 'PHOTO', 'PLAN', 'SCOPE', 'COST_DOCUMENT', 'IMPORT', 'INVOICE', 'OTHER'));
