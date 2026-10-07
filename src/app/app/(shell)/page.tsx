import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Info, Plus, Shapes, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Greeting } from "@/components/app/greeting";
import { PageBody } from "@/components/app/page-header";
import { DemoBadge, StatusBadge } from "@/components/app/status-badge";
import { requireCompany } from "@/lib/auth/context";
import { getDashboard } from "@/lib/data/dashboard";
import { date, money, pct, relative } from "@/lib/format";
import { tradeLabel } from "@/lib/trades";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const ctx = await requireCompany();
  const d = await getDashboard(ctx.user.id, ctx.company.id, ctx.company.trades);
  const metrics = [
    { label: "Estimates This Month", value: String(d.metrics.estimatesThisMonth), note: "Created since the 1st" },
    { label: "Total Quoted", value: money(d.metrics.totalQuoted, { cents: false }), note: "Sent estimates · 90 days" },
    { label: "Accepted Revenue", value: money(d.metrics.acceptedRevenue, { cents: false }), note: "Accepted & won · 90 days" },
    { label: "Average Estimate", value: d.metrics.averageEstimate === null ? "—" : money(d.metrics.averageEstimate, { cents: false }), note: "Customer price · 90 days" },
    { label: "Win Rate", value: d.metrics.winRate === null ? "—" : pct(d.metrics.winRate, 0), note: d.metrics.decided ? `${d.metrics.decided} decided · 90 days` : "No decisions yet" },
    { label: "Active Projects", value: String(d.metrics.activeProjects), note: "Not completed or lost" },
  ];
  return (
    <PageBody>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-navy sm:text-3xl">
            <Greeting name={ctx.user.firstName} />
          </h1>
          <p className="text-muted-foreground">{ctx.company.name}</p>
        </div>
        <Button asChild size="lg" variant="brand" className="w-full sm:w-auto">
          <Link href="/app/new">
            <Plus /> NEW ESTIMATE
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {metrics.map((m) => (
          <div key={m.label} className="rounded-xl border bg-white p-4">
            <div className="text-xs font-medium text-muted-foreground">{m.label}</div>
            <div className="mt-1 font-display text-2xl font-extrabold text-navy tabular sm:text-[1.7rem]">{m.value}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">{m.note}</div>
          </div>
        ))}
      </div>

      {d.alerts.length > 0 && (
        <section aria-label="Cost alerts" className="grid gap-2 md:grid-cols-2">
          {d.alerts.map((a) => (
            <Link key={a.title} href={a.href} className={`flex gap-3 rounded-xl border p-4 transition-colors hover:bg-white ${a.level === "warning" ? "border-amber-200 bg-amber-50" : "bg-sky-50/60 border-sky-100"}`}>
              {a.level === "warning" ? <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" /> : <Info className="mt-0.5 size-5 shrink-0 text-sky-700" />}
              <div>
                <div className="text-sm font-semibold">{a.title}</div>
                <div className="text-xs text-muted-foreground">{a.detail}</div>
              </div>
            </Link>
          ))}
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card className="gap-0 py-0">
          <CardHeader className="flex flex-row items-center justify-between border-b py-4">
            <CardTitle className="text-base">Recent Estimates</CardTitle>
            <Link href="/app/projects" className="text-sm text-muted-foreground hover:text-foreground">All projects →</Link>
          </CardHeader>
          <CardContent className="px-0">
            {d.recentEstimates.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No estimates yet. <Link href="/app/new" className="font-medium text-navy underline">Price your first job</Link>.
              </div>
            ) : (
              <>
                <table className="hidden w-full text-sm md:table">
                  <thead className="bg-steel/60 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 font-medium">Project</th>
                      <th className="px-4 py-2 font-medium">Client</th>
                      <th className="px-4 py-2 font-medium">Created</th>
                      <th className="px-4 py-2 text-right font-medium">Amount</th>
                      <th className="px-4 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {d.recentEstimates.map((e) => (
                      <tr key={e.id} className="hover:bg-steel/40">
                        <td className="px-4 py-3">
                          <Link href={`/app/estimates/${e.id}`} className="font-medium text-navy hover:underline">{e.title}</Link>
                          <div className="mt-0.5 flex gap-1.5">
                            {e.incompleteItems > 0 && <span className="text-[11px] font-medium text-amber-700">{e.incompleteItems} item{e.incompleteItems > 1 ? "s" : ""} need info</span>}
                            {e.usesDemoData && <DemoBadge />}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{e.clientName ?? "—"}</td>
                        <td className="px-4 py-3 text-muted-foreground">{date(e.createdAt)}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular">{money(e.customerPrice, { cents: false })}</td>
                        <td className="px-4 py-3"><StatusBadge status={e.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="divide-y md:hidden">
                  {d.recentEstimates.map((e) => (
                    <li key={e.id}>
                      <Link href={`/app/estimates/${e.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <div className="truncate font-medium text-navy">{e.title}</div>
                          <div className="text-xs text-muted-foreground">{e.clientName ?? "No client"} · {date(e.createdAt)}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold tabular">{money(e.customerPrice, { cents: false })}</div>
                          <StatusBadge status={e.status} className="mt-1" />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="gap-3">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base"><Shapes className="size-4" /> Quick Assemblies</CardTitle>
              <Link href="/app/assemblies" className="text-xs text-muted-foreground hover:text-foreground">Browse</Link>
            </CardHeader>
            <CardContent className="grid gap-1.5">
              {d.quickAssemblies.map((a) => (
                <Link key={a.code} href={`/app/new?assembly=${encodeURIComponent(a.code)}`} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm hover:bg-steel/60">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{a.name}</span>
                    <span className="text-xs text-muted-foreground">{tradeLabel(a.tradeKey)}{a.usageCount ? ` · used ${a.usageCount}×` : ""}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              ))}
            </CardContent>
          </Card>
          <Card className="gap-3">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base"><Users className="size-4" /> Recent Clients</CardTitle>
              <Link href="/app/clients" className="text-xs text-muted-foreground hover:text-foreground">All</Link>
            </CardHeader>
            <CardContent className="space-y-1">
              {d.recentClients.length === 0 && <p className="text-sm text-muted-foreground">No clients yet.</p>}
              {d.recentClients.map((c) => (
                <Link key={c.id} href={`/app/clients/${c.id}`} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-steel/60">
                  <span className="font-medium">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{c.projects} project{c.projects === 1 ? "" : "s"}</span>
                </Link>
              ))}
            </CardContent>
          </Card>
          <Card className="gap-3">
            <CardHeader>
              <CardTitle className="text-base">Recent Activity</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3">
                {d.activity.length === 0 && <li className="text-sm text-muted-foreground">Nothing yet.</li>}
                {d.activity.map((a) => (
                  <li key={a.id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />
                    <div>
                      <div>{a.summary}</div>
                      <div className="text-xs text-muted-foreground">{a.userName ?? "System"} · {relative(a.createdAt)}</div>
                    </div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </PageBody>
  );
}
