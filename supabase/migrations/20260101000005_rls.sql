-- Row Level Security.
-- The application server runs every tenant query as role `authenticated` with
-- request.jwt.claims set to the signed-in user, so these policies are the
-- final authority on which company can see which rows.

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated, anon;

-- Enable RLS everywhere.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ── Tenant-owned tables: members read, editors write ──
do $$
declare t text;
begin
  foreach t in array array[
    'clients', 'projects', 'estimates', 'estimate_sections', 'estimate_assemblies', 'estimate_component_snapshots',
    'estimate_items', 'estimate_review_decisions', 'project_cost_overrides', 'proposals', 'proposal_options',
    'historical_actual_costs', 'uploaded_cost_documents', 'company_cost_items', 'company_labor_rates',
    'company_productivity_rates', 'company_assemblies'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_company_member(company_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_edit_company(company_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_edit_company(company_id)) with check (public.can_edit_company(company_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_edit_company(company_id))', t || '_delete', t);
  end loop;
end $$;

-- Read-only to members (written by the server on behalf of public proposal pages).
do $$
declare t text;
begin
  foreach t in array array['proposal_acceptances', 'proposal_questions', 'proposal_events'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_company_member(company_id))', t || '_select', t);
  end loop;
end $$;
create policy proposal_questions_update on public.proposal_questions for update to authenticated
  using (public.can_edit_company(company_id)) with check (public.can_edit_company(company_id));

-- ── Shared catalog tables: Industry rows visible to all signed-in users, company rows only to members ──
do $$
declare t text;
begin
  foreach t in array array['cost_items', 'labor_roles', 'productivity_rates', 'equipment_items', 'templates', 'pricing_sources', 'scope_review_rules', 'units'] loop
    execute format($p$create policy %I on public.%I for select to authenticated
      using (company_id is null or public.is_company_member(company_id) or public.is_platform_admin())$p$, t || '_select', t);
    execute format($p$create policy %I on public.%I for insert to authenticated
      with check ((company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin()))$p$, t || '_insert', t);
    execute format($p$create policy %I on public.%I for update to authenticated
      using ((company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin()))
      with check ((company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin()))$p$, t || '_update', t);
    execute format($p$create policy %I on public.%I for delete to authenticated
      using ((company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin()))$p$, t || '_delete', t);
  end loop;
end $$;

-- Assemblies: companies only see PUBLISHED/DEPRECATED Industry versions; admins see everything.
create policy assemblies_select on public.assemblies for select to authenticated using (
  (company_id is null and status in ('PUBLISHED', 'DEPRECATED'))
  or public.is_company_member(company_id)
  or public.is_platform_admin()
);
create policy assemblies_insert on public.assemblies for insert to authenticated with check (
  (company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin())
);
create policy assemblies_update on public.assemblies for update to authenticated using (
  (company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin())
) with check (
  (company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin())
);
create policy assemblies_delete on public.assemblies for delete to authenticated using (
  (company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin())
);

-- Child tables inherit visibility from their parent assembly / template / item.
create or replace function public.can_view_assembly(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assemblies a where a.id = aid and (
      (a.company_id is null and a.status in ('PUBLISHED', 'DEPRECATED'))
      or public.is_company_member(a.company_id) or public.is_platform_admin()))
$$;
create or replace function public.can_edit_assembly(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assemblies a where a.id = aid and (
      (a.company_id is not null and public.can_edit_company(a.company_id))
      or (a.company_id is null and public.is_platform_admin())))
$$;

create policy assembly_components_select on public.assembly_components for select to authenticated using (public.can_view_assembly(assembly_id));
create policy assembly_components_write on public.assembly_components for all to authenticated using (public.can_edit_assembly(assembly_id)) with check (public.can_edit_assembly(assembly_id));
create policy assembly_modifiers_select on public.assembly_modifiers for select to authenticated using (public.can_view_assembly(assembly_id));
create policy assembly_modifiers_write on public.assembly_modifiers for all to authenticated using (public.can_edit_assembly(assembly_id)) with check (public.can_edit_assembly(assembly_id));
create policy modifier_options_select on public.modifier_options for select to authenticated using (
  exists (select 1 from public.assembly_modifiers m where m.id = modifier_id and public.can_view_assembly(m.assembly_id)));
create policy modifier_options_write on public.modifier_options for all to authenticated using (
  exists (select 1 from public.assembly_modifiers m where m.id = modifier_id and public.can_edit_assembly(m.assembly_id)))
  with check (exists (select 1 from public.assembly_modifiers m where m.id = modifier_id and public.can_edit_assembly(m.assembly_id)));

create policy template_sections_select on public.template_sections for select to authenticated using (
  exists (select 1 from public.templates t where t.id = template_id and (t.company_id is null or public.is_company_member(t.company_id) or public.is_platform_admin())));
create policy template_sections_write on public.template_sections for all to authenticated using (
  exists (select 1 from public.templates t where t.id = template_id and ((t.company_id is not null and public.can_edit_company(t.company_id)) or (t.company_id is null and public.is_platform_admin()))))
  with check (exists (select 1 from public.templates t where t.id = template_id and ((t.company_id is not null and public.can_edit_company(t.company_id)) or (t.company_id is null and public.is_platform_admin()))));
create policy template_items_select on public.template_items for select to authenticated using (
  exists (select 1 from public.template_sections s join public.templates t on t.id = s.template_id
          where s.id = template_section_id and (t.company_id is null or public.is_company_member(t.company_id) or public.is_platform_admin())));
create policy template_items_write on public.template_items for all to authenticated using (
  exists (select 1 from public.template_sections s join public.templates t on t.id = s.template_id
          where s.id = template_section_id and ((t.company_id is not null and public.can_edit_company(t.company_id)) or (t.company_id is null and public.is_platform_admin()))))
  with check (exists (select 1 from public.template_sections s join public.templates t on t.id = s.template_id
          where s.id = template_section_id and ((t.company_id is not null and public.can_edit_company(t.company_id)) or (t.company_id is null and public.is_platform_admin()))));

create policy cost_item_aliases_select on public.cost_item_aliases for select to authenticated using (
  exists (select 1 from public.cost_items i where i.id = cost_item_id and (i.company_id is null or public.is_company_member(i.company_id) or public.is_platform_admin())));
create policy cost_item_aliases_write on public.cost_item_aliases for all to authenticated using (
  exists (select 1 from public.cost_items i where i.id = cost_item_id and ((i.company_id is not null and public.can_edit_company(i.company_id)) or (i.company_id is null and public.is_platform_admin()))))
  with check (exists (select 1 from public.cost_items i where i.id = cost_item_id and ((i.company_id is not null and public.can_edit_company(i.company_id)) or (i.company_id is null and public.is_platform_admin()))));

-- Observations: Industry/public observations visible to all; private ones only to their company.
create policy pricing_observations_select on public.pricing_observations for select to authenticated using (
  company_id is null or public.is_company_member(company_id) or public.is_platform_admin());
create policy pricing_observations_insert on public.pricing_observations for insert to authenticated with check (
  (company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin()));
create policy pricing_observations_update on public.pricing_observations for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy equipment_rates_select on public.equipment_rates for select to authenticated using (
  company_id is null or public.is_company_member(company_id) or public.is_platform_admin());
create policy equipment_rates_write on public.equipment_rates for all to authenticated using (
  (company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin()))
  with check ((company_id is not null and public.can_edit_company(company_id)) or (company_id is null and public.is_platform_admin()));

-- Reference data: readable by everyone signed in, written by Industry admins.
do $$
declare t text;
begin
  foreach t in array array['catalog_divisions', 'catalog_categories', 'regions', 'cost_item_prices', 'labor_rates', 'regional_cost_factors'] loop
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin())', t || '_admin', t);
  end loop;
end $$;
grant select on public.catalog_divisions, public.catalog_categories, public.regions to anon;
create policy catalog_divisions_anon on public.catalog_divisions for select to anon using (true);
create policy catalog_categories_anon on public.catalog_categories for select to anon using (true);
create policy regions_anon on public.regions for select to anon using (true);

-- ── Tenancy tables ──
create policy users_select on public.users for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.company_members me join public.company_members them on them.company_id = me.company_id
    where me.user_id = auth.uid() and them.user_id = users.id));
create policy users_update on public.users for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy companies_select on public.companies for select to authenticated using (public.is_company_member(id) or public.is_platform_admin());
create policy companies_update on public.companies for update to authenticated using (public.can_admin_company(id)) with check (public.can_admin_company(id));

create policy company_members_select on public.company_members for select to authenticated using (public.is_company_member(company_id));
create policy company_members_write on public.company_members for all to authenticated using (public.can_admin_company(company_id)) with check (public.can_admin_company(company_id));
create policy company_invitations_select on public.company_invitations for select to authenticated using (public.can_admin_company(company_id));
create policy company_invitations_write on public.company_invitations for all to authenticated using (public.can_admin_company(company_id)) with check (public.can_admin_company(company_id));

create policy company_settings_select on public.company_settings for select to authenticated using (public.is_company_member(company_id));
create policy company_settings_update on public.company_settings for update to authenticated using (public.can_admin_company(company_id)) with check (public.can_admin_company(company_id));
create policy data_contribution_consents_select on public.data_contribution_consents for select to authenticated using (public.is_company_member(company_id));
create policy data_contribution_consents_insert on public.data_contribution_consents for insert to authenticated with check (public.can_admin_company(company_id));

create policy subscriptions_select on public.subscriptions for select to authenticated using (public.is_company_member(company_id));
create policy activity_log_select on public.activity_log for select to authenticated using (public.is_company_member(company_id));
create policy activity_log_insert on public.activity_log for insert to authenticated with check (public.is_company_member(company_id) and user_id = auth.uid());

create policy uploaded_files_select on public.uploaded_files for select to authenticated using (public.is_company_member(company_id) or public.is_platform_admin());
create policy uploaded_files_insert on public.uploaded_files for insert to authenticated with check (public.can_edit_company(company_id) or (company_id is null and public.is_platform_admin()));
create policy uploaded_files_update on public.uploaded_files for update to authenticated using (public.can_edit_company(company_id)) with check (public.can_edit_company(company_id));
create policy uploaded_files_delete on public.uploaded_files for delete to authenticated using (public.can_edit_company(company_id));

create policy platform_admins_select on public.platform_admins for select to authenticated using (user_id = auth.uid() or public.is_platform_admin());

-- Search analytics: users record their own searches; only Industry admins read aggregates.
create policy catalog_search_events_insert on public.catalog_search_events for insert to authenticated with check (user_id = auth.uid());
create policy catalog_search_events_select on public.catalog_search_events for select to authenticated using (public.is_platform_admin());
create policy catalog_missing_item_requests_insert on public.catalog_missing_item_requests for insert to authenticated with check (user_id = auth.uid());
create policy catalog_missing_item_requests_select on public.catalog_missing_item_requests for select to authenticated using (public.is_platform_admin() or public.is_company_member(company_id));
create policy catalog_missing_item_requests_update on public.catalog_missing_item_requests for update to authenticated using (public.is_platform_admin() or public.can_edit_company(company_id)) with check (public.is_platform_admin() or public.can_edit_company(company_id));

create policy data_imports_admin on public.data_imports for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy catalog_review_queue_admin on public.catalog_review_queue for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

-- local_credentials, auth_tokens: RLS enabled with no policies → never accessible to `authenticated`.
revoke all on public.local_credentials, public.auth_tokens from authenticated, anon;
