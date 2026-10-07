import { Button } from "@/components/ui/button";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { addRegionalFactorAction, saveRegionAction } from "@/lib/actions/admin";
import { date } from "@/lib/format";
import { ActionForm } from "../admin-client";
import { F, S } from "../forms";
import { AdminHeader, DataTable, Panel, Pill } from "../ui";

export const metadata = { title: "Regions" };

export default async function RegionsPage() {
  const user = await requirePlatformAdmin();
  const d = await withTenant(user.id, async (tx) => ({
    regions: await tx<{ id: string; code: string; name: string; kind: string; postalPrefixes: string[]; companies: number; observations: number }[]>`
      select r.id, r.code, r.name, r.kind, r.postal_prefixes,
        (select count(*)::int from companies c where c.region_id = r.id) as companies,
        (select count(*)::int from pricing_observations o where o.region_id = r.id and o.company_id is null) as observations
      from regions r order by r.kind, r.code`,
    factors: await tx<{ id: string; region: string; division: string | null; materialFactor: number; laborFactor: number; equipmentFactor: number; isDemo: boolean; effectiveDate: string; source: string | null }[]>`
      select f.id, r.code as region, d.name as division, f.material_factor, f.labor_factor, f.equipment_factor, f.is_demo, f.effective_date, s.name as source
      from regional_cost_factors f join regions r on r.id = f.region_id left join catalog_divisions d on d.id = f.division_id left join pricing_sources s on s.id = f.source_id
      order by r.code, f.effective_date desc limit 200`,
    divisions: await tx<{ id: string; code: string; name: string }[]>`select id, code, name from catalog_divisions order by display_order`,
    sources: await tx<{ id: string; name: string; isDemo: boolean }[]>`select id, name, is_demo from pricing_sources where company_id is null order by is_demo, name`,
  }));
  return (
    <div className="space-y-6">
      <AdminHeader title="Regions" description="Pricing regions map ZIP prefixes to local data. Price selection prefers observations from the company's own postal area, then region, then national." />
      <DataTable head={["Region", "Kind", "ZIP prefixes", "Companies", "Observations"]} minWidth={760}>
        {d.regions.map((r) => (
          <tr key={r.id}>
            <td className="px-3 py-2"><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.code}</div></td>
            <td className="px-3 py-2 text-xs">{r.kind.toLowerCase()}</td>
            <td className="max-w-80 px-3 py-2 text-xs text-muted-foreground">{r.postalPrefixes.length ? r.postalPrefixes.join(", ") : "—"}</td>
            <td className="px-3 py-2 tabular">{r.companies}</td>
            <td className="px-3 py-2 tabular">{r.observations}</td>
          </tr>
        ))}
      </DataTable>
      <Panel title="Add or update a region">
        <ActionForm action={saveRegionAction} success="Region saved" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <F label="Code" name="code" placeholder="US-FL-TPA" required />
          <F label="Name" name="name" required />
          <S label="Kind" name="kind" defaultValue="METRO" options={["NATIONAL", "STATE", "METRO", "CUSTOM"].map((k) => ({ value: k, label: k.toLowerCase() }))} />
          <F label="ZIP prefixes (3 digits, comma separated)" name="postalPrefixes" placeholder="335, 336, 337" />
          <div><Button type="submit" variant="brand">Save region</Button></div>
        </ActionForm>
      </Panel>
      <Panel title="Regional cost factors" description="Multipliers relative to national reference. Shown for transparency; company and local data always take precedence.">
        <DataTable head={["Region", "Division", "Material", "Labor", "Equipment", "Effective", "Source"]} minWidth={760} empty={d.factors.length ? false : "No regional factors yet."}>
          {d.factors.map((f) => (
            <tr key={f.id}>
              <td className="px-3 py-2">{f.region}</td>
              <td className="px-3 py-2 text-xs">{f.division ?? "All"}</td>
              <td className="px-3 py-2 tabular">{f.materialFactor}</td>
              <td className="px-3 py-2 tabular">{f.laborFactor}</td>
              <td className="px-3 py-2 tabular">{f.equipmentFactor}</td>
              <td className="px-3 py-2 text-xs">{date(f.effectiveDate)}</td>
              <td className="px-3 py-2 text-xs">{f.source ?? "—"} {f.isDemo && <Pill tone="demo">DEMO</Pill>}</td>
            </tr>
          ))}
        </DataTable>
        <ActionForm action={addRegionalFactorAction} success="Factor added" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <S label="Region" name="regionId" required options={[{ value: "", label: "Choose…" }, ...d.regions.map((r) => ({ value: r.id, label: r.code }))]} />
          <S label="Division" name="divisionId" options={[{ value: "", label: "All divisions" }, ...d.divisions.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))]} />
          <F label="Material ×" name="materialFactor" type="number" step="0.0001" defaultValue={1} />
          <F label="Labor ×" name="laborFactor" type="number" step="0.0001" defaultValue={1} />
          <F label="Equipment ×" name="equipmentFactor" type="number" step="0.0001" defaultValue={1} />
          <S label="Source" name="sourceId" required options={[{ value: "", label: "Choose…" }, ...d.sources.map((s) => ({ value: s.id, label: `${s.name}${s.isDemo ? " — DEMO" : ""}` }))]} />
          <F label="Notes" name="notes" />
          <div className="flex items-end"><Button type="submit" variant="brand">Add factor</Button></div>
        </ActionForm>
      </Panel>
    </div>
  );
}
