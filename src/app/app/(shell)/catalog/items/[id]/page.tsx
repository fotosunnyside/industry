import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { ConfidenceBadge, DemoBadge } from "@/components/app/status-badge";
import { PriceHistoryChart, type PricePoint } from "@/components/charts/charts";
import { canEdit, requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { pricingContextFor } from "@/lib/data/estimates";
import { loadPriceCandidates, selectFor } from "@/lib/data/pricing";
import { computeConfidence, TIER_LABEL } from "@/lib/engine";
import { date, unitMoney } from "@/lib/format";
import { tradeLabel } from "@/lib/trades";
import { ItemForms } from "./item-forms";

export const metadata: Metadata = { title: "Cost item" };

const GROUP: Record<string, string> = {
  COMPANY_ENTERED: "Company cost",
  INVOICE: "Company invoices & actuals",
  PURCHASE_ORDER: "Company invoices & actuals",
  COMPLETED_JOB_ACTUAL: "Company invoices & actuals",
  SUPPLIER: "Supplier observations",
  CONTRACTOR_QUOTE: "Supplier observations",
  SUBCONTRACTOR_QUOTE: "Supplier observations",
  MANUFACTURER: "Supplier observations",
  RETAIL_REFERENCE: "Reference",
  INDUSTRY_REFERENCE: "Reference",
  PUBLIC_DATA: "Reference",
  EXTERNAL_PROVIDER: "Reference",
  DEMO: "Demo data",
};

export default async function ItemPage({ params }: PageProps<"/app/catalog/items/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireCompany();
  const data = await withTenant(ctx.user.id, async (tx) => {
    const [item] = await tx<{ id: string; itemCode: string; name: string; description: string | null; costType: string; defaultUnit: string; manufacturer: string | null; manufacturerPartNumber: string | null; sku: string | null; upc: string | null; packageQuantity: number | null; packageUnit: string | null; coverageQuantity: number | null; coverageUnit: string | null; dimensions: string | null; isCompany: boolean; tradeKey: string | null }[]>`
      select i.id, i.item_code, i.name, i.description, i.cost_type, i.default_unit, i.manufacturer, i.manufacturer_part_number, i.sku, i.upc, i.package_quantity, i.package_unit,
             i.coverage_quantity, i.coverage_unit, i.dimensions, (i.company_id is not null) as is_company, d.trade_key
      from cost_items i left join catalog_divisions d on d.id = i.division_id where i.id = ${id}`;
    if (!item) return null;
    const aliases = await tx<{ alias: string }[]>`select alias from cost_item_aliases where cost_item_id = ${id} order by alias`;
    const [company] = await tx<{ unitCost: number; unit: string; vendor: string | null; notes: string | null; updatedAt: Date }[]>`
      select unit_cost, unit, vendor, notes, updated_at from company_cost_items where company_id = ${ctx.company.id} and cost_item_id = ${id}`;
    const history = await tx<{ id: string; price: number; unit: string; sourceType: string; sourceName: string | null; observedAt: Date; isDemo: boolean; companyOwned: boolean; postalCode: string | null; verificationStatus: string }[]>`
      select o.id, o.price, o.unit, o.source_type, s.name as source_name, o.observed_at, (o.is_demo or coalesce(s.is_demo, false)) as is_demo, (o.company_id is not null) as company_owned, o.postal_code, o.verification_status
      from pricing_observations o left join pricing_sources s on s.id = o.source_id
      where o.cost_item_id = ${id} and (o.company_id is null or o.company_id = ${ctx.company.id})
      order by o.observed_at desc limit 200`;
    const pricing = pricingContextFor(ctx.company.id, ctx.settings, ctx.company);
    const unit = item.defaultUnit;
    const sel = selectFor((await loadPriceCandidates(tx, [id], pricing)).get(id), unit, pricing);
    const assemblies = await tx<{ id: string; code: string; name: string }[]>`
      select distinct on (a.code) a.id, a.code, a.name from assembly_components c join assemblies a on a.id = c.assembly_id
      where c.cost_item_id = ${id} and ((a.company_id is null and a.status = 'PUBLISHED') or a.company_id = ${ctx.company.id}) order by a.code, a.version desc limit 30`;
    return { item, aliases, company: company ?? null, history, sel, assemblies };
  });
  if (!data) notFound();
  const { item, sel } = data;
  const conf = computeConfidence(
    [...(sel.selected ? [sel.selected] : []), ...sel.alternatives]
      .filter((c) => c.kind !== "PROJECT_OVERRIDE" && c.convertedPrice !== null)
      .map((c) => ({ price: c.convertedPrice!, sourceType: c.sourceType, observedAt: c.observedAt, verified: c.verified, isDemo: c.isDemo, geography: c.geography })),
  );
  const points: PricePoint[] = data.history
    .filter((h) => h.unit === item.defaultUnit)
    .map((h) => ({ t: new Date(h.observedAt).getTime(), price: h.price, group: h.isDemo ? "Demo data" : (GROUP[h.sourceType] ?? "Reference"), source: `${h.sourceName ?? h.sourceType.replace(/_/g, " ").toLowerCase()}${h.isDemo ? " (DEMO)" : ""}` }))
    .sort((a, b) => a.t - b.t);
  const groups = [...new Set(points.map((p) => p.group))];
  const specs: [string, string | null][] = [
    ["Manufacturer", item.manufacturer],
    ["Mfr part #", item.manufacturerPartNumber],
    ["SKU", item.sku],
    ["UPC", item.upc],
    ["Package", item.packageQuantity ? `${item.packageQuantity} ${item.packageUnit ?? ""}` : null],
    ["Coverage", item.coverageQuantity ? `${item.coverageQuantity} ${item.coverageUnit ?? ""} per ${item.defaultUnit}` : null],
    ["Dimensions", item.dimensions],
  ];
  return (
    <PageBody>
      <PageHeader
        eyebrow={<Link href="/app/catalog" className="hover:underline">Cost Catalog</Link>}
        title={item.name}
        description={`${item.itemCode} · ${item.costType.toLowerCase()} · per ${item.defaultUnit}${item.tradeKey ? ` · ${tradeLabel(item.tradeKey)}` : ""}${item.isCompany ? " · custom company item" : ""}`}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <section className="rounded-2xl border bg-white p-4 sm:p-5">
            <h2 className="text-xs font-bold tracking-[0.2em] text-navy uppercase">Cost details</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">Current selected cost</div>
                {sel.selected ? (
                  <div className="flex items-center gap-2">
                    <span className="font-display text-3xl font-extrabold text-navy tabular">{unitMoney(sel.resolution.unitCost)}</span>
                    <span className="text-sm text-muted-foreground">/ {item.defaultUnit}</span>
                  </div>
                ) : (
                  <div className="font-display text-xl font-extrabold text-amber-700">PRICE REQUIRED</div>
                )}
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Source</div>
                <div className="flex items-center gap-1.5 font-medium">{sel.selected?.sourceName ?? "—"} {sel.selected?.isDemo && <DemoBadge />}</div>
                <div className="text-xs text-muted-foreground">{sel.selected?.tier ? TIER_LABEL[sel.selected.tier] : ""}{sel.selected ? ` · ${date(sel.selected.observedAt)}` : ""}{sel.selected?.regionName ? ` · ${sel.selected.regionName}` : ""}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Data confidence</div>
                <ConfidenceBadge level={conf.level} />
                <div className="mt-1 text-[11px] text-muted-foreground">{conf.explanation.slice(0, 2).join(" · ")}</div>
              </div>
            </div>
            <h3 className="mt-5 mb-2 text-sm font-semibold">Alternatives</h3>
            {sel.alternatives.length === 0 ? (
              <p className="text-sm text-muted-foreground">No other prices are stored for this item.</p>
            ) : (
              <ul className="divide-y rounded-xl border">
                {sel.alternatives.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium">{a.sourceName} {a.isDemo && <DemoBadge />}</div>
                      <div className="text-xs text-muted-foreground">{a.sourceType.replace(/_/g, " ").toLowerCase()} · {date(a.observedAt)}{a.tier ? ` · ${TIER_LABEL[a.tier]}` : ""}{a.excludedReason ? ` · not eligible: ${a.excludedReason}` : ""}</div>
                    </div>
                    <div className="font-semibold tabular">{unitMoney(a.convertedPrice ?? a.price)}<span className="text-xs font-normal text-muted-foreground">/{a.convertedPrice !== null ? item.defaultUnit : a.unit}</span></div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border bg-white p-4 sm:p-5">
            <h2 className="text-xs font-bold tracking-[0.2em] text-navy uppercase">Price over time</h2>
            <p className="text-xs text-muted-foreground">Company cost vs. supplier observations vs. reference. History is never overwritten.</p>
            <div className="mt-3"><PriceHistoryChart points={points} unit={item.defaultUnit} groups={groups} /></div>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium">Table view ({data.history.length} observations)</summary>
              <div className="mt-2 max-h-80 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1">Date</th><th>Source</th><th>Type</th><th className="text-right">Price</th></tr></thead>
                  <tbody className="divide-y">
                    {data.history.map((h) => (
                      <tr key={h.id}>
                        <td className="py-1.5">{date(h.observedAt)}</td>
                        <td>{h.sourceName ?? (h.companyOwned ? "Company" : "—")} {h.isDemo && <DemoBadge />}</td>
                        <td className="text-xs text-muted-foreground">{h.sourceType.replace(/_/g, " ").toLowerCase()}</td>
                        <td className="text-right tabular">{unitMoney(h.price)}/{h.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
        </div>
        <aside className="space-y-6">
          <ItemForms itemId={item.id} defaultUnit={item.defaultUnit} company={data.company} canEdit={canEdit(ctx.role) && ctx.can.companyCatalog} entitled={ctx.can.companyCatalog} postalCode={ctx.company.postalCode} />
          <section className="rounded-2xl border bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">Specifications</h2>
            {item.description && <p className="mb-2 text-sm text-muted-foreground">{item.description}</p>}
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
              {specs.filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
            {data.aliases.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Also known as: {data.aliases.map((a) => a.alias).join(", ")}</p>}
          </section>
          <section className="rounded-2xl border bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">Used in assemblies</h2>
            {data.assemblies.length === 0 ? <p className="text-sm text-muted-foreground">Not used in any assembly.</p> : (
              <ul className="space-y-1 text-sm">{data.assemblies.map((a) => <li key={a.id}><Link className="hover:underline" href={`/app/assemblies/${a.id}`}>{a.name}</Link> <span className="text-xs text-muted-foreground">{a.code}</span></li>)}</ul>
            )}
          </section>
        </aside>
      </div>
    </PageBody>
  );
}
