import { Button } from "@/components/ui/button";
import { DemoBadge } from "@/components/app/status-badge";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { addLaborRateAction, saveLaborRoleAction } from "@/lib/actions/admin";
import { date } from "@/lib/format";
import { TRADES } from "@/lib/trades";
import { ActionForm } from "../admin-client";
import { F, S } from "../forms";
import { AdminHeader, DataTable, Panel } from "../ui";
import { BlsImport } from "./bls-import";

export const metadata = { title: "Labor" };

export default async function LaborPage() {
  const user = await requirePlatformAdmin();
  const { roles, sources, regions } = await withTenant(user.id, async (tx) => ({
    roles: await tx<{ id: string; code: string; name: string; tradeKey: string | null; rate: number | null; baseWage: number | null; isDemo: boolean | null; effectiveDate: string | null; source: string | null; history: number }[]>`
      select r.id, r.code, r.name, r.trade_key, lr.burdened_rate as rate, lr.base_wage, lr.is_demo, lr.effective_date, s.name as source,
        (select count(*)::int from labor_rates x where x.labor_role_id = r.id) as history
      from labor_roles r
      left join lateral (select * from labor_rates x where x.labor_role_id = r.id order by x.effective_date desc, x.created_at desc limit 1) lr on true
      left join pricing_sources s on s.id = lr.source_id
      where r.company_id is null order by r.name`,
    sources: await tx<{ id: string; name: string; isDemo: boolean }[]>`select id, name, is_demo from pricing_sources where company_id is null order by is_demo, name`,
    regions: await tx<{ id: string; code: string; name: string }[]>`select id, code, name from regions order by kind, code`,
  }));
  const srcOpts = [{ value: "", label: "Choose a source…" }, ...sources.map((s) => ({ value: s.id, label: `${s.name}${s.isDemo ? " — DEMO" : ""}` }))];
  const regionOpts = [{ value: "", label: "National" }, ...regions.map((r) => ({ value: r.id, label: `${r.code} · ${r.name}` }))];
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-6">
      <AdminHeader title="Labor" description="Reference labor roles and burdened rates. New rates are appended — history is kept — and the newest effective rate is used. Companies' own rates always win." />
      <Panel
        title="Import BLS wages"
        description={<>Download the national, state or metro file from <a href="https://www.bls.gov/oes/tables.htm" target="_blank" rel="noreferrer noopener" className="underline">BLS OEWS tables</a> and upload it here. Median hourly wages become public reference rates for the 16 trades, with employer FICA (7.65%) as the only burden. Re-importing a year adds nothing twice.</>}
      >
        <BlsImport />
      </Panel>
      <DataTable head={["Role", "Current burdened rate", "Base wage", "Effective", "Source", "History", "Add a new rate"]} minWidth={1100}>
        {roles.map((r) => (
          <tr key={r.id} className="align-top">
            <td className="px-3 py-2"><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.code}</div></td>
            <td className="px-3 py-2 tabular">{r.rate === null ? <span className="text-xs font-semibold text-amber-700">PRICE REQUIRED</span> : <>${r.rate.toFixed(2)}/hr {r.isDemo && <DemoBadge />}</>}</td>
            <td className="px-3 py-2 tabular">{r.baseWage === null ? "—" : `$${r.baseWage.toFixed(2)}`}</td>
            <td className="px-3 py-2 text-xs">{r.effectiveDate ? date(r.effectiveDate) : "—"}</td>
            <td className="px-3 py-2 text-xs">{r.source ?? "—"}</td>
            <td className="px-3 py-2 tabular">{r.history}</td>
            <td className="px-3 py-2">
              <details>
                <summary className="cursor-pointer text-sm font-medium underline">New rate</summary>
                <ActionForm action={addLaborRateAction.bind(null, r.id)} success="Rate added" className="mt-2 grid w-[420px] grid-cols-2 gap-2">
                  <F label="Base wage $/hr" name="baseWage" type="number" step="0.01" min={0} required />
                  <F label="Payroll %" name="payrollBurdenPct" type="number" step="0.1" defaultValue={10} />
                  <F label="Workers comp %" name="workersCompPct" type="number" step="0.1" defaultValue={0} />
                  <F label="Benefits $/hr" name="benefitsPerHour" type="number" step="0.01" defaultValue={0} />
                  <F label="Other %" name="otherBurdenPct" type="number" step="0.1" defaultValue={0} />
                  <F label="Effective" name="effectiveDate" type="date" defaultValue={today} />
                  <S label="Region" name="regionId" options={regionOpts} />
                  <S label="Source" name="sourceId" options={srcOpts} required />
                  <div className="col-span-2"><Button type="submit" variant="brand" size="sm">Add rate</Button></div>
                </ActionForm>
              </details>
            </td>
          </tr>
        ))}
      </DataTable>
      <Panel title="Add a labor role">
        <ActionForm action={saveLaborRoleAction} success="Role added" className="grid gap-3 sm:grid-cols-4">
          <F label="Code" name="code" placeholder="LB-CARP" required />
          <F label="Name" name="name" required />
          <S label="Trade" name="tradeKey" options={[{ value: "", label: "—" }, ...TRADES.map((t) => ({ value: t.key, label: t.label }))]} />
          <div className="flex items-end"><Button type="submit" variant="brand">Add role</Button></div>
        </ActionForm>
      </Panel>
    </div>
  );
}
