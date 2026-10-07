import { Button } from "@/components/ui/button";
import { DemoBadge } from "@/components/app/status-badge";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { SOURCE_TYPES } from "@/lib/engine";
import { updateProductivityAction } from "@/lib/actions/admin";
import { TRADES, tradeLabel } from "@/lib/trades";
import { ActionForm } from "../admin-client";
import { F, S } from "../forms";
import { AdminHeader, DataTable, Pager, Pill, qs } from "../ui";

export const metadata = { title: "Productivity" };
const PAGE = 60;

export default async function ProductivityPage({ searchParams }: PageProps<"/admin/productivity">) {
  const user = await requirePlatformAdmin();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const trade = TRADES.some((t) => t.key === s("trade")) ? s("trade") : "";
  const filter = ["demo", "missing", "real"].includes(s("filter")) ? s("filter") : "";
  const page = Math.max(1, Number(s("page")) || 1);
  const rows = await withTenant(user.id, (tx) => tx<{ id: string; activityCode: string; activity: string; tradeKey: string; unit: string; laborHoursPerUnit: number | null; crewSize: number | null; sourceType: string; isDemo: boolean; confidence: string | null; role: string | null; overrides: number; notes: string | null }[]>`
    select p.id, p.activity_code, p.activity, p.trade_key, p.unit, p.labor_hours_per_unit, p.crew_size, p.source_type, p.is_demo, p.confidence, r.name as role, p.notes,
      (select count(*)::int from company_productivity_rates c where c.productivity_rate_id = p.id) as overrides
    from productivity_rates p left join labor_roles r on r.id = p.labor_role_id
    where p.company_id is null and (${trade} = '' or p.trade_key = ${trade})
      and (${filter} = '' or (${filter} = 'demo' and p.is_demo) or (${filter} = 'missing' and p.labor_hours_per_unit is null) or (${filter} = 'real' and not p.is_demo and p.labor_hours_per_unit is not null))
    order by p.trade_key, p.activity limit ${PAGE + 1} offset ${(page - 1) * PAGE}`);
  const href = (patch: Record<string, string | number | null>) => qs("/admin/productivity", { trade, filter, ...patch });
  const types = SOURCE_TYPES.filter((t) => t !== "COMPANY_ENTERED").map((t) => ({ value: t, label: t.toLowerCase().replace(/_/g, " ") }));
  return (
    <div className="space-y-4">
      <AdminHeader title="Productivity" description="Reference labor hours per unit. Demo rates never carry a confidence level. Company overrides (counted here) always replace these rates for that company." />
      <form className="flex flex-col gap-2 sm:flex-row">
        <select name="trade" defaultValue={trade} aria-label="Trade" className="h-10 rounded-lg border bg-white px-3 text-sm"><option value="">All trades</option>{TRADES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
        <select name="filter" defaultValue={filter} aria-label="Filter" className="h-10 rounded-lg border bg-white px-3 text-sm">
          <option value="">All rates</option><option value="real">Real data</option><option value="demo">Demo only</option><option value="missing">Missing hours</option>
        </select>
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      <DataTable head={["Activity", "Trade", "Hours / unit", "Crew", "Source", "Confidence", "Company overrides", "Edit"]} minWidth={1100} empty={rows.length ? false : "No production rates match."}>
        {rows.slice(0, PAGE).map((p) => (
          <tr key={p.id} className="align-top">
            <td className="px-3 py-2"><div className="font-medium">{p.activity}</div><div className="text-xs text-muted-foreground">{p.activityCode}{p.role ? ` · ${p.role}` : ""}</div></td>
            <td className="px-3 py-2 text-xs">{tradeLabel(p.tradeKey)}</td>
            <td className="px-3 py-2 tabular">{p.laborHoursPerUnit === null ? <span className="text-xs font-semibold text-amber-700">PRODUCTIVITY REQUIRED</span> : <>{p.laborHoursPerUnit} <span className="text-xs text-muted-foreground">hr/{p.unit}</span></>}</td>
            <td className="px-3 py-2 tabular">{p.crewSize ?? "—"}</td>
            <td className="px-3 py-2 text-xs">{p.isDemo ? <DemoBadge /> : p.sourceType.toLowerCase().replace(/_/g, " ")}</td>
            <td className="px-3 py-2">{p.confidence ? <Pill tone={p.confidence === "HIGH" ? "good" : p.confidence === "MEDIUM" ? "info" : "neutral"}>{p.confidence.replace("_", " ").toLowerCase()}</Pill> : "—"}</td>
            <td className="px-3 py-2 tabular">{p.overrides}</td>
            <td className="px-3 py-2">
              <details>
                <summary className="cursor-pointer text-sm font-medium underline">Edit</summary>
                <ActionForm action={updateProductivityAction.bind(null, p.id)} success="Production rate updated" className="mt-2 grid w-[380px] grid-cols-2 gap-2">
                  <F label={`Hours per ${p.unit}`} name="laborHoursPerUnit" type="number" step="0.000001" min={0} defaultValue={p.laborHoursPerUnit ?? ""} required />
                  <F label="Crew size" name="crewSize" type="number" step="0.5" min={0} defaultValue={p.crewSize ?? ""} />
                  <S label="Source type" name="sourceType" options={types} defaultValue={p.sourceType} />
                  <S label="Confidence" name="confidence" defaultValue={p.confidence ?? "INSUFFICIENT_DATA"} options={["HIGH", "MEDIUM", "LIMITED", "INSUFFICIENT_DATA"].map((c) => ({ value: c, label: c.replace("_", " ").toLowerCase() }))} />
                  <F label="Notes" name="notes" defaultValue={p.notes ?? ""} className="col-span-2" />
                  <div className="col-span-2"><Button type="submit" size="sm" variant="brand">Save</Button></div>
                </ActionForm>
              </details>
            </td>
          </tr>
        ))}
      </DataTable>
      <Pager page={page} hasMore={rows.length > PAGE} href={(p) => href({ page: p })} />
    </div>
  );
}
