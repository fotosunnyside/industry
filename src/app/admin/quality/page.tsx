import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { date, unitMoney } from "@/lib/format";
import { AdminHeader, DataTable, Panel, Pill } from "../ui";

export const metadata = { title: "Data Quality" };

export default async function QualityPage() {
  const user = await requirePlatformAdmin();
  const d = await withTenant(user.id, async (tx) => {
    const realObs = tx`(select o.* from pricing_observations o left join pricing_sources s on s.id = o.source_id
      where o.company_id is null and not o.is_demo and not coalesce(s.is_demo, false) and o.source_type <> 'DEMO' and o.verification_status <> 'REJECTED')`;
    const noRealPrice = await tx<{ id: string; itemCode: string; name: string; assemblies: number; demoObs: number }[]>`
      select i.id, i.item_code, i.name, count(distinct a.lineage_id)::int as assemblies,
        (select count(*)::int from pricing_observations o where o.cost_item_id = i.id and o.company_id is null and (o.is_demo or o.source_type = 'DEMO')) as demo_obs
      from cost_items i join assembly_components c on c.cost_item_id = i.id join assemblies a on a.id = c.assembly_id
      where i.company_id is null and a.company_id is null and a.status = 'PUBLISHED' and a.is_current
        and not exists (select 1 from ${realObs} r where r.cost_item_id = i.id)
      group by i.id order by assemblies desc, i.name limit 50`;
    const stale = await tx<{ id: string; itemCode: string; name: string; latest: Date; count: number }[]>`
      select i.id, i.item_code, i.name, max(r.observed_at) as latest, count(*)::int as count
      from cost_items i join ${realObs} r on r.cost_item_id = i.id where i.company_id is null
      group by i.id having max(r.observed_at) < now() - interval '12 months' order by latest limit 50`;
    const dispersed = await tx<{ id: string; itemCode: string; name: string; unit: string; n: number; p25: number; median: number; p75: number }[]>`
      select i.id, i.item_code, i.name, r.unit, count(*)::int as n,
        percentile_cont(0.25) within group (order by r.price) as p25, percentile_cont(0.5) within group (order by r.price) as median, percentile_cont(0.75) within group (order by r.price) as p75
      from cost_items i join ${realObs} r on r.cost_item_id = i.id where i.company_id is null and r.observed_at > now() - interval '18 months'
      group by i.id, r.unit having count(*) >= 3 and percentile_cont(0.5) within group (order by r.price) > 0
        and (percentile_cont(0.75) within group (order by r.price) - percentile_cont(0.25) within group (order by r.price)) / percentile_cont(0.5) within group (order by r.price) > 0.5
      order by n desc limit 50`;
    const missingProductivity = await tx<{ id: string; code: string; name: string; component: string }[]>`
      select a.id, a.code, a.name, c.name as component from assemblies a join assembly_components c on c.assembly_id = a.id
      left join productivity_rates p on p.id = c.productivity_rate_id
      where a.company_id is null and a.is_current and a.status <> 'DEPRECATED' and c.cost_type = 'LABOR' and c.sub_assembly_lineage_id is null
        and c.unit <> 'HR' and (p.id is null or p.labor_hours_per_unit is null)
      order by a.code limit 50`;
    const deprecatedRefs = await tx<{ id: string; code: string; name: string; item: string }[]>`
      select a.id, a.code, a.name, i.name as item from assemblies a join assembly_components c on c.assembly_id = a.id join cost_items i on i.id = c.cost_item_id
      where a.company_id is null and a.is_current and a.status = 'PUBLISHED' and i.status = 'DEPRECATED' order by a.code limit 50`;
    const unitMismatch = await tx<{ id: string; itemCode: string; name: string; defaultUnit: string; units: string[] }[]>`
      select i.id, i.item_code, i.name, i.default_unit, array_agg(distinct o.unit) as units
      from cost_items i join pricing_observations o on o.cost_item_id = i.id where i.company_id is null and o.company_id is null and o.unit <> i.default_unit
      group by i.id order by i.name limit 50`;
    return { noRealPrice, stale, dispersed, missingProductivity, deprecatedRefs, unitMismatch };
  });
  const itemLink = (id: string, name: string, code: string) => (
    <Link href={`/admin/items/${id}`} className="font-medium text-navy hover:underline">{name}<div className="text-xs font-normal text-muted-foreground">{code}</div></Link>
  );
  return (
    <div className="space-y-6">
      <AdminHeader title="Data Quality" description="Where the shared catalog needs real data. Every count here comes from stored records — nothing is estimated." />
      <Panel title={`Items in published assemblies with no real price (${d.noRealPrice.length}${d.noRealPrice.length === 50 ? "+" : ""})`} description="These fall back to demo data or show PRICE REQUIRED. Highest-impact first.">
        <DataTable head={["Item", "Used by assemblies", "Demo observations"]} minWidth={480} empty={d.noRealPrice.length ? false : "Every item used in a published assembly has real pricing."}>
          {d.noRealPrice.map((r) => (
            <tr key={r.id}><td className="px-3 py-2">{itemLink(r.id, r.name, r.itemCode)}</td><td className="px-3 py-2 tabular">{r.assemblies}</td><td className="px-3 py-2">{r.demoObs ? <Pill tone="demo">{r.demoObs} demo</Pill> : <Pill tone="bad">none</Pill>}</td></tr>
          ))}
        </DataTable>
      </Panel>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Stale pricing" description="Latest real observation is more than 12 months old.">
          <DataTable head={["Item", "Latest", "Observations"]} minWidth={420} empty={d.stale.length ? false : "No stale items."}>
            {d.stale.map((r) => <tr key={r.id}><td className="px-3 py-2">{itemLink(r.id, r.name, r.itemCode)}</td><td className="px-3 py-2">{date(r.latest)}</td><td className="px-3 py-2 tabular">{r.count}</td></tr>)}
          </DataTable>
        </Panel>
        <Panel title="High price dispersion" description="Interquartile range is more than 50% of the median — check units and sources.">
          <DataTable head={["Item", "n", "P25 – P75", "Median"]} minWidth={460} empty={d.dispersed.length ? false : "No high-dispersion items."}>
            {d.dispersed.map((r) => <tr key={r.id + r.unit}><td className="px-3 py-2">{itemLink(r.id, r.name, r.itemCode)}</td><td className="px-3 py-2 tabular">{r.n}</td><td className="px-3 py-2 tabular">{unitMoney(r.p25)} – {unitMoney(r.p75)}</td><td className="px-3 py-2 tabular">{unitMoney(r.median)}/{r.unit}</td></tr>)}
          </DataTable>
        </Panel>
        <Panel title="Labor without production rates" description="These components show PRODUCTIVITY REQUIRED in estimates.">
          <DataTable head={["Assembly", "Component"]} minWidth={420} empty={d.missingProductivity.length ? false : "All labor components have production rates."}>
            {d.missingProductivity.map((r, i) => <tr key={i}><td className="px-3 py-2"><Link href={`/admin/assemblies/${r.id}`} className="font-medium text-navy hover:underline">{r.name}</Link><div className="text-xs text-muted-foreground">{r.code}</div></td><td className="px-3 py-2">{r.component}</td></tr>)}
          </DataTable>
        </Panel>
        <Panel title="Published assemblies using deprecated items">
          <DataTable head={["Assembly", "Deprecated item"]} minWidth={420} empty={d.deprecatedRefs.length ? false : "None."}>
            {d.deprecatedRefs.map((r, i) => <tr key={i}><td className="px-3 py-2"><Link href={`/admin/assemblies/${r.id}`} className="font-medium text-navy hover:underline">{r.name}</Link></td><td className="px-3 py-2">{r.item}</td></tr>)}
          </DataTable>
        </Panel>
        <Panel title="Unit mismatches" description="Observations recorded in a different unit than the item's default. Conversions only happen when safe.">
          <DataTable head={["Item", "Default unit", "Observed units"]} minWidth={420} empty={d.unitMismatch.length ? false : "None."}>
            {d.unitMismatch.map((r) => <tr key={r.id}><td className="px-3 py-2">{itemLink(r.id, r.name, r.itemCode)}</td><td className="px-3 py-2">{r.defaultUnit}</td><td className="px-3 py-2">{r.units.join(", ")}</td></tr>)}
          </DataTable>
        </Panel>
      </div>
    </div>
  );
}
