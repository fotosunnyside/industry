import { Button } from "@/components/ui/button";
import { DemoBadge } from "@/components/app/status-badge";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { addEquipmentRateAction, saveEquipmentAction } from "@/lib/actions/admin";
import { date, unitMoney } from "@/lib/format";
import { ActionForm } from "../admin-client";
import { F, S } from "../forms";
import { AdminHeader, DataTable, Panel } from "../ui";

export const metadata = { title: "Equipment" };

export default async function EquipmentPage() {
  const user = await requirePlatformAdmin();
  const { items, sources, regions } = await withTenant(user.id, async (tx) => ({
    items: await tx<{ id: string; code: string; name: string; category: string | null; defaultUnit: string; operatorRequired: boolean; rate: number | null; unit: string | null; isDemo: boolean | null; effectiveDate: string | null; linkedItem: string | null }[]>`
      select e.id, e.code, e.name, e.category, e.default_unit, e.operator_required, r.rate, r.unit, r.is_demo, r.effective_date, ci.name as linked_item
      from equipment_items e
      left join lateral (select * from equipment_rates x where x.equipment_item_id = e.id and x.company_id is null order by x.effective_date desc, x.created_at desc limit 1) r on true
      left join cost_items ci on ci.id = e.cost_item_id
      where e.company_id is null order by e.name`,
    sources: await tx<{ id: string; name: string; isDemo: boolean }[]>`select id, name, is_demo from pricing_sources where company_id is null order by is_demo, name`,
    regions: await tx<{ id: string; code: string; name: string }[]>`select id, code, name from regions order by kind, code`,
  }));
  return (
    <div className="space-y-6">
      <AdminHeader title="Equipment" description="Rental and equipment reference rates. Equipment priced through the catalog uses cost items with cost type EQUIPMENT; this list tracks standalone equipment rate history." />
      <DataTable head={["Equipment", "Category", "Current rate", "Effective", "Linked item", "Add rate"]} minWidth={980} empty={items.length ? false : "No equipment items yet — add one below. Equipment cost items in Products & Materials are priced through observations."}>
        {items.map((e) => (
          <tr key={e.id} className="align-top">
            <td className="px-3 py-2"><div className="font-medium">{e.name}</div><div className="text-xs text-muted-foreground">{e.code}{e.operatorRequired ? " · operator required" : ""}</div></td>
            <td className="px-3 py-2 text-xs">{e.category ?? "—"}</td>
            <td className="px-3 py-2 tabular">{e.rate === null ? <span className="text-xs font-semibold text-amber-700">PRICE REQUIRED</span> : <>{unitMoney(e.rate)}/{e.unit} {e.isDemo && <DemoBadge />}</>}</td>
            <td className="px-3 py-2 text-xs">{e.effectiveDate ? date(e.effectiveDate) : "—"}</td>
            <td className="px-3 py-2 text-xs">{e.linkedItem ?? "—"}</td>
            <td className="px-3 py-2">
              <details>
                <summary className="cursor-pointer text-sm font-medium underline">New rate</summary>
                <ActionForm action={addEquipmentRateAction.bind(null, e.id)} success="Rate added" className="mt-2 grid w-[360px] grid-cols-2 gap-2">
                  <F label="Rate" name="rate" type="number" step="0.01" min={0} required />
                  <F label="Unit" name="unit" defaultValue={e.defaultUnit} required />
                  <S label="Region" name="regionId" options={[{ value: "", label: "National" }, ...regions.map((r) => ({ value: r.id, label: r.code }))]} />
                  <S label="Source" name="sourceId" required options={[{ value: "", label: "Choose…" }, ...sources.map((s) => ({ value: s.id, label: `${s.name}${s.isDemo ? " — DEMO" : ""}` }))]} />
                  <div className="col-span-2"><Button type="submit" size="sm" variant="brand">Add rate</Button></div>
                </ActionForm>
              </details>
            </td>
          </tr>
        ))}
      </DataTable>
      <Panel title="Add equipment">
        <ActionForm action={saveEquipmentAction} success="Equipment added" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <F label="Code" name="code" placeholder="EQ-SKID-STEER" required />
          <F label="Name" name="name" required className="lg:col-span-2" />
          <F label="Category" name="category" />
          <F label="Default unit" name="defaultUnit" defaultValue="DAY" required />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="operatorRequired" className="size-4" /> Operator required</label>
          <div><Button type="submit" variant="brand">Add equipment</Button></div>
        </ActionForm>
      </Panel>
    </div>
  );
}
