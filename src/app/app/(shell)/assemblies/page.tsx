import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search, Shapes, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { searchAssemblies } from "@/lib/data/search";
import { TRADES, tradeLabel } from "@/lib/trades";

export const metadata: Metadata = { title: "Assemblies" };
const PAGE = 48;

export default async function AssembliesPage({ searchParams }: PageProps<"/app/assemblies">) {
  const ctx = await requireCompany();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const q = s("q").trim().slice(0, 100);
  const trade = s("trade") || null;
  const scope = s("scope") || "all";
  const page = Math.max(1, Number(s("page")) || 1);
  const rows = await withTenant(ctx.user.id, async (tx) => {
    let list: { id: string; lineageId: string; code: string; name: string; tradeKey: string; estimateUnit: string; description: string | null; isCompany: boolean; version?: number; status?: string; favorite?: boolean; components?: number }[];
    if (q) list = await searchAssemblies(tx, { companyId: ctx.company.id, q, trade, trades: ctx.company.trades, limit: PAGE + 1, offset: (page - 1) * PAGE });
    else
      list = await tx`
        select a.id, a.lineage_id, a.code, a.name, a.trade_key, a.estimate_unit, a.description, (a.company_id is not null) as is_company, a.version, a.status,
               coalesce(ca.is_favorite, false) as favorite, (select count(*)::int from assembly_components c where c.assembly_id = a.id) as components
        from assemblies a
        left join company_assemblies ca on ca.assembly_lineage_id = a.lineage_id and ca.company_id = ${ctx.company.id}
        where a.is_current and ((a.company_id = ${ctx.company.id}) or (a.company_id is null and a.status = 'PUBLISHED'))
          and (${trade}::text is null or a.trade_key = ${trade})
          and (${scope} = 'all' or (${scope} = 'company' and a.company_id is not null) or (${scope} = 'favorites' and ca.is_favorite) or (${scope} = 'industry' and a.company_id is null))
        order by coalesce(ca.is_favorite, false) desc, (a.company_id is not null) desc, (a.trade_key = any(${ctx.company.trades})) desc, a.trade_key, a.name
        limit ${PAGE + 1} offset ${(page - 1) * PAGE}`;
    return list;
  });
  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | null> = { q: q || null, trade, scope: scope === "all" ? null : scope, ...patch };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return `/app/assemblies${p.size ? `?${p}` : ""}`;
  };
  return (
    <PageBody>
      <PageHeader
        title="Assemblies"
        description="Reusable construction scopes: components, formulas, labor and modifiers."
        actions={ctx.can.reusableAssemblies ? <Button asChild variant="brand"><Link href="/app/assemblies/new"><Plus /> New assembly</Link></Button> : undefined}
      />
      <div className="flex flex-col gap-3 rounded-2xl border bg-white p-3 lg:flex-row lg:items-center">
        <form className="relative flex-1" action="/app/assemblies">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input name="q" defaultValue={q} placeholder='Search — "shingle tear-off", "vinyl fence", "4 inch slab"' className="h-10 w-full rounded-lg border pr-3 pl-9 text-sm" />
        </form>
        <div className="flex flex-wrap gap-1.5">
          {[["all", "All"], ["company", "Company"], ["favorites", "Favorites"], ["industry", "Industry"]].map(([k, l]) => (
            <Link key={k} href={qs({ scope: k === "all" ? null : k, page: null, q: null })} className={`rounded-full border px-3 py-1.5 text-sm ${scope === k && !q ? "border-navy bg-navy text-white" : ""}`}>{l}</Link>
          ))}
        </div>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Link href={qs({ trade: null, page: null })} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${!trade ? "border-navy bg-navy text-white" : "bg-white"}`}>All trades</Link>
        {TRADES.map((t) => <Link key={t.key} href={qs({ trade: t.key, page: null })} className={`shrink-0 rounded-full border px-3 py-1 text-xs whitespace-nowrap ${trade === t.key ? "border-navy bg-navy text-white" : "bg-white"}`}>{t.label}</Link>)}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={Shapes} title="No assemblies found" description={q ? "Your search was recorded for the Industry catalog team. Build a company assembly to cover it now." : undefined} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.slice(0, PAGE).map((a) => (
            <Link key={a.id} href={`/app/assemblies/${a.id}`} className="flex flex-col rounded-2xl border bg-white p-4 transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-navy">{a.name}</div>
                  <div className="text-xs text-muted-foreground">{tradeLabel(a.tradeKey)} · per {a.estimateUnit} · {a.code}{a.version ? ` · v${a.version}` : ""}</div>
                </div>
                {a.favorite && <Star className="size-4 shrink-0 fill-brand text-brand" />}
              </div>
              {a.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{a.description}</p>}
              <div className="mt-auto flex items-center gap-2 pt-3 text-xs">
                <span className={`rounded px-1.5 py-0.5 font-semibold ${a.isCompany ? "bg-brand/20 text-navy" : "bg-steel text-muted-foreground"}`}>{a.isCompany ? "COMPANY" : "INDUSTRY"}</span>
                {a.status && a.status !== "PUBLISHED" && <StatusBadge status={a.status} />}
                {a.components !== undefined && <span className="text-muted-foreground">{a.components} components</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
      <div className="flex justify-between text-sm">
        {page > 1 ? <Link className="underline" href={qs({ page: String(page - 1) })}>← Previous</Link> : <span />}
        {rows.length > PAGE && <Link className="underline" href={qs({ page: String(page + 1) })}>Next →</Link>}
      </div>
    </PageBody>
  );
}
