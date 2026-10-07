import "server-only";
import type { Tx } from "@/lib/db";

/**
 * Fast fuzzy catalog search (pg_trgm similarity + full-text), server-side and
 * paginated — catalogs are never loaded into the browser. Searches with no
 * useful result are recorded for the "most requested missing items" report.
 */

export interface AssemblyHit {
  id: string;
  lineageId: string;
  code: string;
  name: string;
  tradeKey: string;
  estimateUnit: string;
  description: string | null;
  isCompany: boolean;
  score: number;
}

export interface ItemHit {
  id: string;
  itemCode: string;
  name: string;
  costType: string;
  defaultUnit: string;
  tradeKey: string | null;
  isCompany: boolean;
  companyCost: number | null;
  companyUnit: string | null;
  score: number;
}

function tsQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .map((w) => `${w}:*`)
    .join(" & ");
}

export async function searchAssemblies(tx: Tx, args: { companyId: string; q: string; trades?: string[]; trade?: string | null; limit?: number; offset?: number }): Promise<AssemblyHit[]> {
  const q = args.q.trim().slice(0, 100);
  const limit = Math.min(args.limit ?? 20, 100);
  const tsq = tsQuery(q);
  const trades = args.trades ?? [];
  return tx<AssemblyHit[]>`
    select * from (
      select distinct on (a.lineage_id) a.id, a.lineage_id, a.code, a.name, a.trade_key, a.estimate_unit, a.description, (a.company_id is not null) as is_company,
        (case when ${q} = '' then 0 else greatest(similarity(a.name, ${q}), word_similarity(${q}, a.name), case when ${tsq} <> '' and a.search_text @@ to_tsquery('english', ${tsq || "x"}) then 0.6 else 0 end,
           coalesce((select max(0.5) from unnest(a.tags) t where t ilike '%' || ${q} || '%'), 0)) end
          + case when a.trade_key = any(${trades}) then 0.08 else 0 end
          + case when a.company_id is not null then 0.05 else 0 end
          + case when upper(a.code) = upper(${q}) then 1 else 0 end) as score
      from assemblies a
      where ((a.company_id = ${args.companyId} and a.status <> 'DEPRECATED') or (a.company_id is null and a.status = 'PUBLISHED'))
        and (${args.trade ?? null}::text is null or a.trade_key = ${args.trade ?? null})
        and (${q} = '' or a.name % ${q} or ${q} <% a.name or a.code ilike ${q} || '%' or (${tsq} <> '' and a.search_text @@ to_tsquery('english', ${tsq || "x"}))
             or exists (select 1 from unnest(a.tags) t where t ilike '%' || ${q} || '%'))
      order by a.lineage_id, a.version desc
    ) s
    order by score desc, name
    limit ${limit} offset ${args.offset ?? 0}`;
}

export async function searchItems(tx: Tx, args: { companyId: string; q: string; trade?: string | null; costType?: string | null; companyOnly?: boolean; limit?: number; offset?: number }): Promise<ItemHit[]> {
  const q = args.q.trim().slice(0, 100);
  const limit = Math.min(args.limit ?? 25, 100);
  const tsq = tsQuery(q);
  return tx<ItemHit[]>`
    select i.id, i.item_code, i.name, i.cost_type, i.default_unit, d.trade_key, (i.company_id is not null) as is_company,
           cc.unit_cost as company_cost, cc.unit as company_unit,
           (case when ${q} = '' then 0 else greatest(similarity(i.name, ${q}), word_similarity(${q}, i.name),
              case when ${tsq} <> '' and i.search_text @@ to_tsquery('english', ${tsq || "x"}) then 0.6 else 0 end,
              coalesce((select max(similarity(al.alias, ${q})) from cost_item_aliases al where al.cost_item_id = i.id), 0)) end
            + case when upper(i.item_code) = upper(${q}) then 1 else 0 end) as score
    from cost_items i
    left join catalog_divisions d on d.id = i.division_id
    left join company_cost_items cc on cc.cost_item_id = i.id and cc.company_id = ${args.companyId}
    where (i.company_id is null or i.company_id = ${args.companyId}) and i.status <> 'DEPRECATED'
      and (${args.trade ?? null}::text is null or d.trade_key = ${args.trade ?? null})
      and (${args.costType ?? null}::text is null or i.cost_type = ${args.costType ?? null})
      and (${args.companyOnly ?? false} = false or i.company_id is not null or cc.id is not null)
      and (${q} = '' or i.name % ${q} or ${q} <% i.name or i.item_code ilike ${q} || '%' or i.sku = ${q} or i.upc = ${q} or i.manufacturer_part_number ilike ${q}
           or (${tsq} <> '' and i.search_text @@ to_tsquery('english', ${tsq || "x"}))
           or exists (select 1 from cost_item_aliases al where al.cost_item_id = i.id and (al.alias % ${q} or al.alias ilike '%' || ${q} || '%')))
    order by score desc, i.name
    limit ${limit} offset ${args.offset ?? 0}`;
}

export async function recordSearch(tx: Tx, args: { companyId: string; userId: string; q: string; trade?: string | null; context: string; resultCount: number }): Promise<void> {
  const q = args.q.trim();
  if (q.length < 3) return;
  await tx`insert into catalog_search_events (company_id, user_id, query, trade_key, context, result_count)
           values (${args.companyId}, ${args.userId}, ${q.slice(0, 200)}, ${args.trade ?? null}, ${args.context}, ${args.resultCount})`;
  if (args.resultCount === 0) {
    await tx`insert into catalog_missing_item_requests (company_id, user_id, query, normalized_query, trade_key)
             values (${args.companyId}, ${args.userId}, ${q.slice(0, 200)}, ${q.toLowerCase().replace(/\s+/g, " ").slice(0, 200)}, ${args.trade ?? null})`;
  }
}

export interface GlobalHit {
  type: "project" | "client" | "estimate" | "assembly" | "item" | "template";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

export async function globalSearch(tx: Tx, args: { companyId: string; userId: string; q: string; trades: string[] }): Promise<GlobalHit[]> {
  const q = args.q.trim().slice(0, 100);
  if (q.length < 2) return [];
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const [projects, clients, estimates, templates, assemblies, items] = await Promise.all([
    tx<{ id: string; name: string; status: string }[]>`select id, name, status from projects where company_id = ${args.companyId} and (name ilike ${like} or address_line1 ilike ${like}) order by created_at desc limit 5`,
    tx<{ id: string; name: string; email: string | null }[]>`
      select id, coalesce(nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''), company_name) as name, email
      from clients where company_id = ${args.companyId}
        and (coalesce(first_name, '') || ' ' || coalesce(last_name, '') || ' ' || coalesce(company_name, '') || ' ' || coalesce(email, '')) ilike ${like}
      limit 5`,
    tx<{ id: string; title: string; estimateNumber: string; customerPrice: number }[]>`
      select id, title, estimate_number, customer_price from estimates where company_id = ${args.companyId} and (title ilike ${like} or estimate_number ilike ${like}) order by created_at desc limit 5`,
    tx<{ id: string; name: string; tradeKey: string }[]>`select id, name, trade_key from templates where (company_id is null or company_id = ${args.companyId}) and name ilike ${like} limit 4`,
    searchAssemblies(tx, { companyId: args.companyId, q, trades: args.trades, limit: 6 }),
    searchItems(tx, { companyId: args.companyId, q, limit: 6 }),
  ]);
  await recordSearch(tx, { companyId: args.companyId, userId: args.userId, q, context: "GLOBAL", resultCount: assemblies.length + items.length });
  return [
    ...projects.map((p) => ({ type: "project" as const, id: p.id, title: p.name, subtitle: p.status.replace(/_/g, " ").toLowerCase(), href: `/app/projects/${p.id}` })),
    ...estimates.map((e) => ({ type: "estimate" as const, id: e.id, title: e.title, subtitle: `${e.estimateNumber} · $${Math.round(e.customerPrice).toLocaleString()}`, href: `/app/estimates/${e.id}` })),
    ...clients.map((c) => ({ type: "client" as const, id: c.id, title: c.name, subtitle: c.email ?? "Client", href: `/app/clients/${c.id}` })),
    ...assemblies.map((a) => ({ type: "assembly" as const, id: a.id, title: a.name, subtitle: `${a.code} · per ${a.estimateUnit}${a.isCompany ? " · company" : ""}`, href: `/app/assemblies/${a.id}` })),
    ...items.map((i) => ({ type: "item" as const, id: i.id, title: i.name, subtitle: `${i.itemCode} · ${i.costType.toLowerCase()} · ${i.defaultUnit}`, href: `/app/catalog/items/${i.id}` })),
    ...templates.map((t) => ({ type: "template" as const, id: t.id, title: t.name, subtitle: "Template", href: `/app/new?template=${t.id}` })),
  ];
}
