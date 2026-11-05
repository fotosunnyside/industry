import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, TrendingUp } from "lucide-react";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { ConfidenceBadge, DemoBadge } from "@/components/app/status-badge";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { computeConfidence, convertUnitPrice, percentile, type SourceType } from "@/lib/engine";
import { date, pct, unitMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Price Intelligence" };
export const dynamic = "force-dynamic";

interface CompanyCostRow {
  costItemId: string;
  name: string;
  itemCode: string;
  unitCost: number;
  unit: string;
  vendor: string | null;
  updatedAt: string;
}

interface ObsRow {
  costItemId: string;
  price: number;
  unit: string;
  sourceType: SourceType;
  observedAt: string;
  verified: boolean;
  isDemo: boolean;
  regionId: string | null;
  postalCode: string | null;
  own: boolean;
}

export default async function PriceIntelligencePage({ searchParams }: PageProps<"/app/price-intelligence">) {
  const ctx = await requireCompany();
  const sp = await searchParams;
  const filter = typeof sp.filter === "string" ? sp.filter : "all";
  const staleDays = ctx.settings.supplierMaxAgeDays;

  const { costs, obs, usage } = await withTenant(ctx.user.id, async (tx) => {
    const costs = await tx<CompanyCostRow[]>`
      select cc.cost_item_id, ci.name, ci.item_code, cc.unit_cost, cc.unit, cc.vendor, cc.updated_at
      from company_cost_items cc join cost_items ci on ci.id = cc.cost_item_id
      where cc.company_id = ${ctx.company.id} order by ci.name`;
    const ids = costs.map((c) => c.costItemId);
    const obs = ids.length
      ? await tx<ObsRow[]>`
          select o.cost_item_id, o.price, o.unit, o.source_type, o.observed_at, o.verification_status = 'VERIFIED' as verified,
                 (o.is_demo or coalesce(s.is_demo, false)) as is_demo, o.region_id, o.postal_code, o.company_id is not null as own
          from pricing_observations o left join pricing_sources s on s.id = o.source_id
          where o.cost_item_id = any(${ids}) and o.verification_status <> 'REJECTED' and o.observed_at > now() - interval '24 months'`
      : [];
    // Items used most in this company's estimates that still rely on reference or demo prices.
    const usage = await tx<{ costItemId: string; name: string; uses: number; unit: string }[]>`
      select ci.id as cost_item_id, ci.name, count(*)::int as uses, ci.default_unit as unit
      from estimate_assemblies ea
      cross join lateral jsonb_to_recordset(ea.snapshot -> 'components') as c("costItemId" uuid)
      join cost_items ci on ci.id = c."costItemId"
      where ea.company_id = ${ctx.company.id}
        and not exists (select 1 from company_cost_items cc where cc.company_id = ${ctx.company.id} and cc.cost_item_id = ci.id)
      group by ci.id, ci.name, ci.default_unit order by uses desc limit 12`;
    return { costs, obs, usage };
  });

  const rows = costs.map((c) => {
    const reference = obs.filter((o) => o.costItemId === c.costItemId && !o.own);
    const realRef = reference.filter((o) => !o.isDemo && o.sourceType !== "DEMO");
    const prices = realRef.map((o) => convertUnitPrice(o.price, o.unit, c.unit)).filter((p): p is number => p !== null && p > 0);
    const median = prices.length >= 3 ? percentile(prices, 50) : null;
    const confidence = computeConfidence(
      realRef.map((o) => ({
        price: o.price,
        sourceType: o.sourceType,
        observedAt: o.observedAt,
        verified: o.verified,
        isDemo: o.isDemo,
        geography: o.postalCode && o.postalCode === ctx.company.postalCode ? "POSTAL" : o.regionId && o.regionId === ctx.company.regionId ? "REGION" : "NATIONAL",
      })),
    );
    const ageDays = daysSince(c.updatedAt);
    const diff = median ? (c.unitCost - median) / median : null;
    return { ...c, median, refCount: prices.length, demoOnly: realRef.length === 0 && reference.length > 0, confidence: confidence.level, ageDays, stale: ageDays > staleDays, diff };
  });

  const stale = rows.filter((r) => r.stale);
  const outliers = rows.filter((r) => r.diff !== null && Math.abs(r.diff) >= 0.25);
  const shown = filter === "stale" ? stale : filter === "outliers" ? outliers : rows;

  return (
    <PageBody>
      <PageHeader
        title="Price Intelligence"
        description="How your saved costs compare with stored price observations. Ranges are only shown when at least three real observations exist."
      />
      {!ctx.can.priceIntelligence && (
        <UpgradeNotice feature="Price Intelligence">Company-vs-reference comparisons and estimate price checks are part of Pro. Your saved costs are listed below.</UpgradeNotice>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Your saved costs" value={rows.length} href="/app/price-intelligence" active={filter === "all"} />
        <Stat label={`Older than ${staleDays} days`} value={stale.length} href="/app/price-intelligence?filter=stale" active={filter === "stale"} tone={stale.length ? "warning" : undefined} />
        <Stat label="25%+ away from reference" value={ctx.can.priceIntelligence ? outliers.length : "—"} href="/app/price-intelligence?filter=outliers" active={filter === "outliers"} />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No company costs yet"
          description="Save your own material, labor or subcontractor prices in the Cost Catalog. They will always be used ahead of reference data."
          action={<Link href="/app/catalog" className="text-sm font-semibold underline">Open the Cost Catalog</Link>}
        />
      ) : (
        <div tabIndex={0} className="overflow-x-auto rounded-2xl border bg-white">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-steel/60 text-left text-xs text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Item</th>
                <th className="px-3 py-2.5 text-right font-semibold">Your cost</th>
                <th className="px-3 py-2.5 text-right font-semibold">Reference median</th>
                <th className="px-3 py-2.5 text-right font-semibold">Difference</th>
                <th className="px-3 py-2.5 font-semibold">Confidence</th>
                <th className="px-3 py-2.5 font-semibold">Last updated</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((r) => (
                <tr key={r.costItemId} className="hover:bg-steel/30">
                  <td className="px-4 py-2.5">
                    <Link href={`/app/catalog/items/${r.costItemId}`} className="font-medium text-navy hover:underline">{r.name}</Link>
                    <div className="text-xs text-muted-foreground">{r.itemCode}{r.vendor ? ` · ${r.vendor}` : ""}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular">{unitMoney(r.unitCost)}<span className="text-xs text-muted-foreground">/{r.unit}</span></td>
                  <td className="px-3 py-2.5 text-right tabular">
                    {!ctx.can.priceIntelligence ? "—" : r.median !== null ? <>{unitMoney(r.median)}<div className="text-xs text-muted-foreground">{r.refCount} observations</div></> : r.demoOnly ? <DemoBadge /> : <span className="text-xs text-muted-foreground">Not enough data</span>}
                  </td>
                  <td className={cn("px-3 py-2.5 text-right tabular", r.diff !== null && Math.abs(r.diff) >= 0.25 && "font-semibold text-amber-700")}>
                    {ctx.can.priceIntelligence && r.diff !== null ? `${r.diff > 0 ? "+" : ""}${pct(r.diff * 100, 0)}` : "—"}
                  </td>
                  <td className="px-3 py-2.5">{ctx.can.priceIntelligence ? <ConfidenceBadge level={r.confidence} /> : "—"}</td>
                  <td className="px-3 py-2.5">
                    <span className={cn(r.stale && "inline-flex items-center gap-1 font-medium text-amber-700")}>
                      {r.stale && <AlertTriangle className="size-3.5" />}
                      {date(r.updatedAt)}
                    </span>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">Nothing in this view.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {usage.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-lg font-bold text-navy">Most-used items without your own price</h2>
            <p className="text-sm text-muted-foreground">These come up in your estimates but still use reference or demo pricing. Saving your cost makes future estimates more accurate.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {usage.map((u) => (
              <Link key={u.costItemId} href={`/app/catalog/items/${u.costItemId}`} className="flex items-center justify-between rounded-xl border bg-white px-3 py-2.5 text-sm hover:bg-steel/40">
                <span className="truncate font-medium">{u.name}</span>
                <span className="ml-2 shrink-0 text-xs text-muted-foreground">{u.uses} uses · per {u.unit}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </PageBody>
  );
}

function daysSince(d: string | Date): number {
  return Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);
}

function Stat({ label, value, href, active, tone }: { label: string; value: number | string; href: string; active: boolean; tone?: "warning" }) {
  return (
    <Link href={href} className={cn("rounded-2xl border bg-white p-4 transition-shadow hover:shadow-md", active && "ring-2 ring-brand")}>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className={cn("font-display text-2xl font-bold text-navy tabular", tone === "warning" && "text-amber-700")}>{value}</div>
    </Link>
  );
}
