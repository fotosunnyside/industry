import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { CountLine, HorizontalBars, MoneyBars } from "@/components/charts/charts";
import { requireCompany } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { money, pct } from "@/lib/format";
import { tradeLabel } from "@/lib/trades";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

const RANGES = { "6": 6, "12": 12, "24": 24 } as const;

export default async function AnalyticsPage({ searchParams }: PageProps<"/app/analytics">) {
  const ctx = await requireCompany();
  const sp = await searchParams;
  const rangeKey = (typeof sp.range === "string" && sp.range in RANGES ? sp.range : "12") as keyof typeof RANGES;
  const months = RANGES[rangeKey];
  const advanced = ctx.can.advancedAnalytics;

  const data = await withTenant(ctx.user.id, async (tx) => {
    const monthly = await tx<{ month: string; quoted: number; accepted: number; sent: number; won: number; decided: number }[]>`
      with m as (
        select generate_series(date_trunc('month', now()) - make_interval(months => ${months - 1}), date_trunc('month', now()), interval '1 month') as month
      )
      select to_char(m.month, 'Mon YY') as month,
        coalesce(sum(e.customer_price) filter (where e.status not in ('DRAFT', 'READY')), 0) as quoted,
        coalesce(sum(e.customer_price) filter (where e.status in ('ACCEPTED', 'WON')), 0) as accepted,
        count(e.id) filter (where e.status not in ('DRAFT', 'READY'))::int as sent,
        count(e.id) filter (where e.status in ('ACCEPTED', 'WON'))::int as won,
        count(e.id) filter (where e.status in ('ACCEPTED', 'WON', 'DECLINED', 'LOST'))::int as decided
      from m left join estimates e on e.company_id = ${ctx.company.id} and date_trunc('month', e.created_at) = m.month
      group by m.month order by m.month`;
    const byTrade = advanced
      ? await tx<{ trade: string; value: number }[]>`
          select ea.snapshot ->> 'trade' as trade, sum(ea.selling_price) as value
          from estimate_assemblies ea join estimates e on e.id = ea.estimate_id
          where e.company_id = ${ctx.company.id} and e.status in ('ACCEPTED', 'WON')
            and e.created_at >= date_trunc('month', now()) - make_interval(months => ${months - 1})
          group by 1 order by 2 desc limit 10`
      : [];
    const variance = advanced
      ? await tx<{ projectId: string; name: string; estimated: number; actual: number; lines: number }[]>`
          select p.id as project_id, p.name, sum(h.estimated_total) as estimated, sum(h.actual_total) as actual, count(*)::int as lines
          from historical_actual_costs h join projects p on p.id = h.project_id
          where h.company_id = ${ctx.company.id} and h.actual_total is not null and h.estimated_total is not null
          group by p.id, p.name order by max(h.updated_at) desc limit 20`
      : [];
    const [pipeline] = await tx<{ open: number; openValue: number }[]>`
      select count(*)::int as open, coalesce(sum(customer_price), 0) as open_value
      from estimates where company_id = ${ctx.company.id} and status in ('SENT', 'VIEWED')`;
    return { monthly, byTrade, variance, pipeline };
  });

  const totals = data.monthly.reduce(
    (a, m) => ({ quoted: a.quoted + m.quoted, accepted: a.accepted + m.accepted, sent: a.sent + m.sent, won: a.won + m.won, decided: a.decided + m.decided }),
    { quoted: 0, accepted: 0, sent: 0, won: 0, decided: 0 },
  );
  const winRate = totals.decided ? (totals.won / totals.decided) * 100 : null;
  const winSeries = data.monthly.map((m) => ({ month: m.month, rate: m.decided ? Math.round((m.won / m.decided) * 100) : null }));
  const varianceTotals = data.variance.reduce((a, v) => ({ est: a.est + v.estimated, act: a.act + v.actual }), { est: 0, act: 0 });

  return (
    <PageBody>
      <PageHeader
        title="Analytics"
        description="Quotes, wins and how your estimates compare with what jobs actually cost. Built only from your own records."
        actions={
          <div className="flex rounded-lg border bg-white p-0.5 text-sm" role="group" aria-label="Date range">
            {Object.keys(RANGES).map((k) => (
              <Link key={k} href={`/app/analytics?range=${k}`} aria-current={k === rangeKey ? "true" : undefined} className={cn("rounded-md px-3 py-1.5 font-medium", k === rangeKey ? "bg-navy text-white" : "text-muted-foreground hover:text-navy")}>
                {k} mo
              </Link>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Quoted" value={money(totals.quoted, { cents: false })} hint={`${totals.sent} estimates sent`} />
        <Tile label="Accepted" value={money(totals.accepted, { cents: false })} hint={`${totals.won} won`} />
        <Tile label="Win rate" value={winRate === null ? "—" : pct(winRate, 0)} hint={totals.decided ? `${totals.decided} decided` : "No decisions yet"} />
        <Tile label="Open pipeline" value={money(data.pipeline.openValue, { cents: false })} hint={`${data.pipeline.open} awaiting a decision`} />
      </div>

      {totals.sent === 0 ? (
        <EmptyState icon={BarChart3} title="No quotes in this period" description="Send an estimate or proposal and your quote history will appear here." />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card title="Quoted vs. accepted" subtitle="Customer price by month the estimate was created">
            <MoneyBars data={data.monthly} xKey="month" series={[{ key: "quoted", label: "Quoted" }, { key: "accepted", label: "Accepted" }]} />
          </Card>
          <Card title="Win rate" subtitle="Won ÷ decided (accepted, won, declined, lost)">
            <CountLine data={winSeries} xKey="month" series={[{ key: "rate", label: "Win rate" }]} percent height={280} />
          </Card>
        </div>
      )}

      {!advanced ? (
        <UpgradeNotice feature="Trade breakdowns and estimated-vs-actual analysis" plan="Company" plural>
          See which trades win the most work and how close your estimates land to real job costs.
        </UpgradeNotice>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card title="Accepted work by trade" subtitle="Selling price of accepted scopes">
            {data.byTrade.length ? (
              <HorizontalBars data={data.byTrade.map((t) => ({ label: tradeLabel(t.trade), value: t.value }))} />
            ) : (
              <p className="py-6 text-sm text-muted-foreground">No accepted estimates in this period.</p>
            )}
          </Card>
          <Card
            title="Estimated vs. actual"
            subtitle={data.variance.length ? `Across ${data.variance.length} projects: ${variancePct(varianceTotals.est, varianceTotals.act)} vs. estimate` : "Record actual costs on a project to compare"}
          >
            {data.variance.length ? (
              <div tabIndex={0} className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground uppercase">
                    <tr><th className="py-2 font-semibold">Project</th><th className="py-2 text-right font-semibold">Estimated</th><th className="py-2 text-right font-semibold">Actual</th><th className="py-2 text-right font-semibold">Variance</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.variance.map((v) => (
                      <tr key={v.projectId}>
                        <td className="py-2"><Link href={`/app/projects/${v.projectId}`} className="font-medium text-navy hover:underline">{v.name}</Link></td>
                        <td className="py-2 text-right tabular">{money(v.estimated, { cents: false })}</td>
                        <td className="py-2 text-right tabular">{money(v.actual, { cents: false })}</td>
                        <td className={cn("py-2 text-right font-semibold tabular", v.actual > v.estimated * 1.05 ? "text-red-700" : v.actual < v.estimated * 0.95 ? "text-success" : "")}>{variancePct(v.estimated, v.actual)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">No completed projects with actual costs yet.</p>
            )}
          </Card>
        </div>
      )}
    </PageBody>
  );
}

function variancePct(est: number, act: number) {
  if (!est) return "—";
  const v = ((act - est) / est) * 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border bg-white p-4">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="font-display text-2xl font-bold text-navy tabular">{value}</div>
      <div className="text-xs text-muted-foreground">{hint}</div>
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border bg-white p-4 sm:p-5">
      <h2 className="font-display text-base font-bold text-navy">{title}</h2>
      {subtitle && <p className="mb-3 text-xs text-muted-foreground">{subtitle}</p>}
      {children}
    </section>
  );
}
