import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { DemoBadge } from "@/components/app/status-badge";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { recordSearch, searchItems } from "@/lib/data/search";
import { COST_TYPES } from "@/lib/engine";
import { date, unitMoney } from "@/lib/format";
import { TRADES, tradeLabel } from "@/lib/trades";
import { CatalogActions } from "./catalog-actions";

export const metadata: Metadata = { title: "Cost Catalog" };

const PAGE = 40;

export default async function CatalogPage({ searchParams }: PageProps<"/app/catalog">) {
  const ctx = await requireCompany();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const q = s("q").trim().slice(0, 100);
  const trade = s("trade") || null;
  const costType = s("type") || null;
  const view = s("view") === "company" ? "company" : "all";
  const stale = s("stale") === "1";
  const page = Math.max(1, Number(s("page")) || 1);

  const rows = await withTenant(ctx.user.id, async (tx) => {
    if (q) {
      const hits = await searchItems(tx, { companyId: ctx.company.id, q, trade, costType, companyOnly: view === "company", limit: PAGE + 1, offset: (page - 1) * PAGE });
      if (page === 1) await recordSearch(tx, { companyId: ctx.company.id, userId: ctx.user.id, q, trade, context: "CATALOG", resultCount: hits.length });
      const ids = hits.map((h) => h.id);
      const extra = ids.length
        ? await tx<{ id: string; updatedAt: Date | null; refPrice: number | null; refUnit: string | null; refDemo: boolean | null }[]>`
            select i.id, cc.updated_at, o.price as ref_price, o.unit as ref_unit, o.is_demo as ref_demo
            from cost_items i left join company_cost_items cc on cc.cost_item_id = i.id and cc.company_id = ${ctx.company.id}
            left join lateral (select price, unit, is_demo from pricing_observations where cost_item_id = i.id and company_id is null order by observed_at desc limit 1) o on true
            where i.id = any(${ids})`
        : [];
      return hits.map((h) => ({ ...h, ...extra.find((e) => e.id === h.id)! }));
    }
    return tx<{ id: string; itemCode: string; name: string; costType: string; defaultUnit: string; tradeKey: string | null; isCompany: boolean; companyCost: number | null; companyUnit: string | null; updatedAt: Date | null; refPrice: number | null; refUnit: string | null; refDemo: boolean | null }[]>`
      select i.id, i.item_code, i.name, i.cost_type, i.default_unit, d.trade_key, (i.company_id is not null) as is_company,
             cc.unit_cost as company_cost, cc.unit as company_unit, cc.updated_at, o.price as ref_price, o.unit as ref_unit, o.is_demo as ref_demo
      from cost_items i
      left join catalog_divisions d on d.id = i.division_id
      left join company_cost_items cc on cc.cost_item_id = i.id and cc.company_id = ${ctx.company.id}
      left join lateral (select price, unit, is_demo from pricing_observations where cost_item_id = i.id and company_id is null order by observed_at desc limit 1) o on true
      where (i.company_id is null or i.company_id = ${ctx.company.id}) and i.status <> 'DEPRECATED'
        and (${trade}::text is null or d.trade_key = ${trade}) and (${costType}::text is null or i.cost_type = ${costType})
        and (${view} = 'all' or i.company_id is not null or cc.id is not null)
        and (${stale} = false or cc.updated_at < now() - interval '180 days')
      order by (cc.id is not null) desc, d.display_order nulls last, i.name
      limit ${PAGE + 1} offset ${(page - 1) * PAGE}`;
  });
  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | null> = { q: q || null, trade, type: costType, view: view === "company" ? "company" : null, stale: stale ? "1" : null, ...patch };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return `/app/catalog${p.size ? `?${p}` : ""}`;
  };
  return (
    <PageBody>
      <PageHeader
        title="Cost Catalog"
        description="The Industry Cost Catalog plus your private company costs. Your costs always outrank reference data."
        actions={
          <>
            <Button asChild variant="outline"><a href="/api/catalog/export"><Download /> Export CSV</a></Button>
            <CatalogActions canEdit={ctx.can.companyCatalog && ctx.role !== "VIEWER"} initialQuery={q} />
          </>
        }
      />
      <div className="flex flex-col gap-3 rounded-2xl border bg-white p-3 lg:flex-row lg:items-center">
        <form className="relative flex-1" action="/app/catalog">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input name="q" defaultValue={q} placeholder='Search items — e.g. "OSB", "drywall", "ready mix", SKU or UPC' className="h-10 w-full rounded-lg border bg-white pr-3 pl-9 text-sm" />
          {trade && <input type="hidden" name="trade" value={trade} />}
          {view === "company" && <input type="hidden" name="view" value="company" />}
        </form>
        <div className="flex flex-wrap gap-1.5">
          <Link href={qs({ view: null, page: null })} className={`rounded-full border px-3 py-1.5 text-sm ${view === "all" ? "border-navy bg-navy text-white" : ""}`}>All items</Link>
          <Link href={qs({ view: "company", page: null })} className={`rounded-full border px-3 py-1.5 text-sm ${view === "company" ? "border-navy bg-navy text-white" : ""}`}>My company costs</Link>
          <Link href={qs({ stale: stale ? null : "1", view: "company", page: null })} className={`rounded-full border px-3 py-1.5 text-sm ${stale ? "border-amber-500 bg-amber-50" : ""}`}>Not updated 180+ days</Link>
        </div>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Link href={qs({ trade: null, page: null })} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${!trade ? "border-navy bg-navy text-white" : "bg-white"}`}>All divisions</Link>
        {TRADES.map((t) => (
          <Link key={t.key} href={qs({ trade: t.key, page: null })} className={`shrink-0 rounded-full border px-3 py-1 text-xs whitespace-nowrap ${trade === t.key ? "border-navy bg-navy text-white" : "bg-white"}`}>{t.label}</Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[null, ...COST_TYPES].map((c) => (
          <Link key={c ?? "all"} href={qs({ type: c, page: null })} className={`rounded-md border px-2 py-0.5 text-xs ${costType === c ? "border-navy bg-navy text-white" : "bg-white"}`}>{c ? c.toLowerCase() : "all types"}</Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={BookOpen} title={q ? `Nothing in the catalog matches “${q}”` : "No items"} description={q ? "We recorded this search so the Industry team knows what to add. Create a custom item for your company in the meantime." : undefined} action={q ? <CatalogActions canEdit={ctx.can.companyCatalog && ctx.role !== "VIEWER"} initialQuery={q} createOnly /> : undefined} />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-white">
          <table className="hidden w-full text-sm md:table">
            <thead className="bg-steel/60 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Item</th>
                <th className="px-4 py-2 font-medium">Division</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 text-right font-medium">Company cost</th>
                <th className="px-4 py-2 text-right font-medium">Latest reference</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.slice(0, PAGE).map((r) => (
                <tr key={r.id} className="hover:bg-steel/40">
                  <td className="px-4 py-2.5">
                    <Link href={`/app/catalog/items/${r.id}`} className="font-medium text-navy hover:underline">{r.name}</Link>
                    <div className="text-xs text-muted-foreground">{r.itemCode} · per {r.defaultUnit}{r.isCompany && <span className="ml-1 rounded bg-brand/20 px-1 font-semibold text-navy">CUSTOM</span>}</div>
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{r.tradeKey ? tradeLabel(r.tradeKey) : "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{r.costType.toLowerCase()}</td>
                  <td className="px-4 py-2.5 text-right tabular">
                    {r.companyCost !== null ? <><span className="font-semibold">{unitMoney(r.companyCost)}</span><span className="text-xs text-muted-foreground">/{r.companyUnit}</span>{r.updatedAt && <div className="text-[11px] text-muted-foreground">{date(r.updatedAt)}</div>}</> : <span className="text-xs text-muted-foreground">Not set</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular">
                    {r.refPrice !== null ? <span className="inline-flex items-center gap-1.5">{r.refDemo && <DemoBadge />}{unitMoney(r.refPrice)}<span className="text-xs text-muted-foreground">/{r.refUnit}</span></span> : <span className="text-xs font-semibold text-amber-700">PRICE REQUIRED</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y md:hidden">
            {rows.slice(0, PAGE).map((r) => (
              <li key={r.id}>
                <Link href={`/app/catalog/items/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0"><div className="truncate font-medium text-navy">{r.name}</div><div className="text-xs text-muted-foreground">{r.costType.toLowerCase()} · per {r.defaultUnit}</div></div>
                  <div className="text-right text-sm tabular">{r.companyCost !== null ? unitMoney(r.companyCost) : r.refPrice !== null ? <span className="text-muted-foreground">{unitMoney(r.refPrice)}{r.refDemo ? " demo" : ""}</span> : <span className="text-xs text-amber-700">PRICE REQUIRED</span>}</div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex justify-between text-sm">
        {page > 1 ? <Link className="underline" href={qs({ page: String(page - 1) })}>← Previous</Link> : <span />}
        {rows.length > PAGE && <Link className="underline" href={qs({ page: String(page + 1) })}>Next →</Link>}
      </div>
    </PageBody>
  );
}
