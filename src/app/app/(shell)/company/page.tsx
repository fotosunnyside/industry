import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Settings, Users } from "lucide-react";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { DemoBadge } from "@/components/app/status-badge";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { Button } from "@/components/ui/button";
import { requireCompany } from "@/lib/auth/context";
import { PLANS } from "@/lib/billing/plans";
import { withTenant } from "@/lib/db";
import { date, money, num } from "@/lib/format";
import { tradeLabel } from "@/lib/trades";

export const metadata: Metadata = { title: "Company" };
export const dynamic = "force-dynamic";

export default async function CompanyPage() {
  const ctx = await requireCompany();
  const insights = ctx.can.historicalInsights;

  const data = await withTenant(ctx.user.id, async (tx) => {
    const [counts] = await tx<{ members: number; estimates: number; projects: number; clients: number; costs: number; assemblies: number }[]>`
      select (select count(*)::int from company_members where company_id = ${ctx.company.id}) as members,
             (select count(*)::int from estimates where company_id = ${ctx.company.id}) as estimates,
             (select count(*)::int from projects where company_id = ${ctx.company.id}) as projects,
             (select count(*)::int from clients where company_id = ${ctx.company.id}) as clients,
             (select count(*)::int from company_cost_items where company_id = ${ctx.company.id}) as costs,
             (select count(*)::int from assemblies where company_id = ${ctx.company.id} and is_current) as assemblies`;
    const members = await tx<{ id: string; name: string | null; email: string; role: string }[]>`
      select m.id, u.full_name as name, u.email, m.role from company_members m join users u on u.id = m.user_id
      where m.company_id = ${ctx.company.id} order by m.created_at`;
    // Production: reference vs. company expected vs. company actual, per assembly with recorded actuals.
    const production = insights
      ? await tx<{ assemblyCode: string; description: string; unit: string | null; jobs: number; estHoursPerUnit: number | null; actHoursPerUnit: number | null; lastCostPerUnit: number | null; avgCostPerUnit: number | null; lastDate: string }[]>`
          select h.assembly_code, max(h.description) as description, max(h.unit) as unit, count(*)::int as jobs,
            sum(h.estimated_labor_hours) / nullif(sum(h.estimated_quantity) filter (where h.estimated_labor_hours is not null), 0) as est_hours_per_unit,
            sum(h.actual_labor_hours) / nullif(sum(h.actual_quantity) filter (where h.actual_labor_hours is not null), 0) as act_hours_per_unit,
            (array_agg(h.actual_total / nullif(h.actual_quantity, 0) order by h.updated_at desc))[1] as last_cost_per_unit,
            avg(h.actual_total / nullif(h.actual_quantity, 0)) as avg_cost_per_unit,
            max(h.updated_at) as last_date
          from historical_actual_costs h
          where h.company_id = ${ctx.company.id} and h.assembly_code is not null and h.actual_total is not null
          group by h.assembly_code order by max(h.updated_at) desc limit 30`
      : [];
    const productivity = await tx<{ id: string; activity: string; unit: string; tradeKey: string; reference: number | null; referenceDemo: boolean; company: number }[]>`
      select p.id, p.activity, p.unit, p.trade_key, p.labor_hours_per_unit as reference, p.is_demo as reference_demo, cp.labor_hours_per_unit as company
      from company_productivity_rates cp join productivity_rates p on p.id = cp.productivity_rate_id
      where cp.company_id = ${ctx.company.id} order by p.trade_key, p.activity`;
    return { counts, members, production, productivity };
  });

  const plan = PLANS[ctx.plan];
  return (
    <PageBody>
      <PageHeader
        eyebrow="Company"
        title={ctx.company.name}
        description={`${plan.name} plan · ${ctx.company.postalCode ? `Pricing region ${ctx.company.postalCode}` : "No postal code set"} · Your role: ${ctx.role.toLowerCase()}`}
        actions={
          <Button asChild variant="outline">
            <Link href="/app/settings/company"><Settings className="size-4" /> Company settings</Link>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Team members", data.counts.members, "/app/settings/team"],
          ["Projects", data.counts.projects, "/app/projects"],
          ["Estimates", data.counts.estimates, "/app/projects"],
          ["Clients", data.counts.clients, "/app/clients"],
          ["Saved costs", data.counts.costs, "/app/price-intelligence"],
          ["Company assemblies", data.counts.assemblies, "/app/assemblies?scope=company"],
        ].map(([label, value, href]) => (
          <Link key={label} href={String(href)} className="rounded-2xl border bg-white p-4 hover:shadow-md">
            <div className="text-xs font-medium text-muted-foreground">{label}</div>
            <div className="font-display text-2xl font-bold text-navy tabular">{value}</div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_2fr]">
        <section className="min-w-0 rounded-2xl border bg-white p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-navy"><Users className="size-4" /> Team</h2>
            <Link href="/app/settings/team" className="text-sm font-medium underline">Manage</Link>
          </div>
          <ul className="divide-y">
            {data.members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{m.name ?? m.email}</div>
                  <div className="truncate text-xs text-muted-foreground">{m.email}</div>
                </div>
                <span className="rounded-full bg-steel px-2 py-0.5 text-xs font-semibold">{m.role}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-1 border-t pt-3 text-sm">
            <div className="flex items-center gap-2 font-semibold text-navy"><Building2 className="size-4" /> Trades</div>
            <div className="flex flex-wrap gap-1.5">
              {ctx.company.trades.length ? ctx.company.trades.map((t) => <span key={t} className="rounded-full border px-2 py-0.5 text-xs">{tradeLabel(t)}</span>) : <span className="text-muted-foreground">None selected</span>}
            </div>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border bg-white p-4 sm:p-5">
          <h2 className="font-display text-base font-bold text-navy">Company intelligence</h2>
          <p className="mb-3 text-xs text-muted-foreground">What your own completed jobs say — expected vs. actual labor and the cost you actually paid per unit.</p>
          {!insights ? (
            <UpgradeNotice feature="Historical insights" plan="Pro" />
          ) : data.production.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">Record actual costs on completed projects and your production history will build up here.</p>
          ) : (
            <div tabIndex={0} className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="py-2 font-semibold">Scope</th>
                    <th className="py-2 text-right font-semibold">Expected hrs/unit</th>
                    <th className="py-2 text-right font-semibold">Actual hrs/unit</th>
                    <th className="py-2 text-right font-semibold">Last cost/unit</th>
                    <th className="py-2 text-right font-semibold">Avg cost/unit</th>
                    <th className="py-2 text-right font-semibold">Jobs</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.production.map((p) => (
                    <tr key={p.assemblyCode}>
                      <td className="py-2"><div className="font-medium">{p.description}</div><div className="text-xs text-muted-foreground">{p.assemblyCode} · last {date(p.lastDate)}</div></td>
                      <td className="py-2 text-right tabular">{p.estHoursPerUnit === null ? "—" : num(p.estHoursPerUnit, 3)}</td>
                      <td className="py-2 text-right tabular">{p.actHoursPerUnit === null ? "—" : num(p.actHoursPerUnit, 3)}</td>
                      <td className="py-2 text-right tabular">{p.lastCostPerUnit === null ? "—" : `${money(p.lastCostPerUnit)}/${p.unit ?? "unit"}`}</td>
                      <td className="py-2 text-right tabular">{p.avgCostPerUnit === null ? "—" : `${money(p.avgCostPerUnit)}/${p.unit ?? "unit"}`}</td>
                      <td className="py-2 text-right tabular">{p.jobs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="min-w-0 rounded-2xl border bg-white p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-navy">Your production rates</h2>
            <p className="text-xs text-muted-foreground">Company overrides always replace the reference rate in new estimates.</p>
          </div>
          <Link href="/app/settings/labor" className="text-sm font-medium underline">Edit</Link>
        </div>
        {data.productivity.length === 0 ? (
          <p className="text-sm text-muted-foreground">No company production rates yet. Reference rates are used until you set your own.</p>
        ) : (
          <div tabIndex={0} className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs text-muted-foreground uppercase">
                <tr><th className="py-2 font-semibold">Activity</th><th className="py-2 text-right font-semibold">Reference hrs/unit</th><th className="py-2 text-right font-semibold">Your hrs/unit</th></tr>
              </thead>
              <tbody className="divide-y">
                {data.productivity.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2"><div className="font-medium">{p.activity}</div><div className="text-xs text-muted-foreground">{tradeLabel(p.tradeKey)} · per {p.unit}</div></td>
                    <td className="py-2 text-right tabular">{p.reference === null ? "—" : num(p.reference, 3)} {p.referenceDemo && <DemoBadge />}</td>
                    <td className="py-2 text-right font-semibold tabular">{num(p.company, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PageBody>
  );
}
