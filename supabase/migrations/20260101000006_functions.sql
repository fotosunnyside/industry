-- Document numbering usable by estimators (company_settings itself is admin-writable only).
create or replace function public.next_document_number(cid uuid, kind text) returns text
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  prefix text;
begin
  if auth.uid() is not null and not public.can_edit_company(cid) then
    raise exception 'not authorized';
  end if;
  if kind = 'ESTIMATE' then
    update company_settings set next_estimate_number = next_estimate_number + 1
      where company_id = cid returning next_estimate_number - 1, estimate_number_prefix into n, prefix;
  elsif kind = 'PROPOSAL' then
    update company_settings set next_proposal_number = next_proposal_number + 1
      where company_id = cid returning next_proposal_number - 1, proposal_number_prefix into n, prefix;
  else
    raise exception 'unknown document kind %', kind;
  end if;
  if n is null then
    raise exception 'company settings missing';
  end if;
  return prefix || n::text;
end $$;

-- Usage tracking for company quick assemblies (estimators can't otherwise write company_assemblies counters for others).
create or replace function public.touch_company_assembly(cid uuid, lineage uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.can_edit_company(cid) then
    raise exception 'not authorized';
  end if;
  insert into company_assemblies (company_id, assembly_lineage_id, usage_count, last_used_at)
  values (cid, lineage, 1, now())
  on conflict (company_id, assembly_lineage_id)
  do update set usage_count = company_assemblies.usage_count + 1, last_used_at = now();
end $$;

grant execute on function public.next_document_number(uuid, text) to authenticated;
grant execute on function public.touch_company_assembly(uuid, uuid) to authenticated;
