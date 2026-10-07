import Link from "next/link";
import { CountLine } from "@/components/charts/charts";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withService, withTenant } from "@/lib/db";
import { date } from "@/lib/format";
import { AdminHeader, DataTable, Metric, Panel, Pill, STATUS_TONE } from "./ui";

export const metadata = { title: "Overview" };

export default async function AdminOverview() {
  const user = await requirePlatformAdmin();
  const d = await withTenant(user.id, async (tx) => {
    const [m] = await tx<{
      items: number; assemblies: number; published: number; inReview: number; drafts: number; observations: number; realObs: number; demoObs: number; verifiedObs: number;
      coveredItems: number; usedItems: number; demoProductivity: number; productivity: number; laborRates: number; demoLabor: number; 
      review: number; missing: number; sources: number;
    }[]>`
      with used as (select distinct c.cost_item_id from assembly_components c join assemblies a on a.id = c.assembly_id where a.company_id is null and a.status = 'PUBLISHED' and a.is_current and c.cost_item_id is not null),
      real_obs as (select o.cost_item_id from pricing_observations o left join pricing_sources s on s.id = o.source_id
                   where o.company_id is null and not o.is_demo and not coalesce(s.is_demo, false) and o.source_type <> 'DEMO' and o.verification_status <> 'REJECTED' and o.observed_at > now() - interval '18 months')
      select
        (select count(*)::int from cost_items where company_id is null and status = 'ACTIVE') as items,
        (select count(distinct lineage_id)::int from assemblies where company_id is null) as assemblies,
        (select count(*)::int from assemblies where company_id is null and status = 'PUBLISHED' and is_current) as published,
        (select count(*)::int from assemblies where company_id is null and status = 'IN_REVIEW') as in_review,
        (select count(*)::int from assemblies where company_id is null and status = 'DRAFT') as drafts,
        (select count(*)::int from pricing_observations where company_id is null) as observations,
        (select count(*)::int from real_obs) as real_obs,
        (select count(*)::int from pricing_observations where company_id is null and (is_demo or source_type = 'DEMO')) as demo_obs,
        (select count(*)::int from pricing_observations where company_id is null and verification_status = 'VERIFIED' and not is_demo) as verified_obs,
        (select count(*)::int from (select cost_item_id from real_obs where cost_item_id in (select cost_item_id from used) group by 1 having count(*) >= 3) x) as covered_items,
        (select count(*)::int from used) as used_items,
        (select count(*)::int from productivity_rates where company_id is null and is_demo) as demo_productivity,
        (select count(*)::int from productivity_rates where company_id is null) as productivity,
        (select count(*)::int from labor_rates) as labor_rates,
        (select count(*)::int from labor_rates where is_demo) as demo_labor,
        (select count(*)::int from catalog_review_queue where status = 'PENDING') as review,
        (select count(distinct normalized_query)::int from catalog_missing_item_requests where status = 'OPEN') as missing,
        (select count(*)::int from pricing_sources where company_id is null) as sources`;
    const monthly = await tx<{ month: string; real: number; demo: number }[]>`
      with months as (select generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') as m)
      select to_char(m, 'Mon YY') as month,
        count(o.id) filter (where not o.is_demo and o.source_type <> 'DEMO')::int as real,
        count(o.id) filter (where o.is_demo or o.source_type = 'DEMO')::int as demo
      from months left join pricing_observations o on o.company_id is null and date_trunc('month', o.created_at) = m
      group by m order by m`;
    const imports = await tx<{ id: string; fileName: string; target: string; status: string; totalRows: number; importedRows: number; reviewRows: number; createdAt: Date }[]>`
      select id, file_name, target, status, total_rows, imported_rows, review_rows, created_at from data_imports order by created_at desc limit 8`;
    return { m, monthly, imports };
  });
  // Platform-wide totals span every tenant, which RLS hides even from admins; this page is admin-gated above.
  const [platform] = await withService((tx) => tx<{ companies: number; users: number; estimates: number }[]>`
    select (select count(*)::int from companies) as companies, (select count(*)::int from users) as users, (select count(*)::int from estimates) as estimates`);
  const coverage = d.m.usedItems ? Math.round((d.m.coveredItems / d.m.usedItems) * 100) : 0;
  return (
    <div className="space-y-6">
      <AdminHeader title="Industry Data" description="The shared catalog every company estimates from. Real data only counts when it has provenance; demo data is tracked separately and never counts toward coverage or confidence." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Metric label="Published assemblies" value={d.m.published} hint={`${d.m.inReview} in review · ${d.m.drafts} drafts`} href="/admin/assemblies" />
        <Metric label="Active products & materials" value={d.m.items} href="/admin/items" />
        <Metric label="Real price coverage" value={`${coverage}%`} hint={`${d.m.coveredItems} of ${d.m.usedItems} items in published assemblies have ≥3 real observations`} tone={coverage < 50 ? "warn" : "good"} href="/admin/quality" />
        <Metric label="Price observations" value={d.m.observations} hint={`${d.m.realObs} real (18 mo) · ${d.m.demoObs} demo · ${d.m.verifiedObs} verified`} href="/admin/observations" />
        <Metric label="Review queue" value={d.m.review} tone={d.m.review ? "warn" : undefined} href="/admin/review" />
        <Metric label="Missing items (open)" value={d.m.missing} href="/admin/missing" />
        <Metric label="Production rates" value={d.m.productivity} hint={`${d.m.demoProductivity} demo`} href="/admin/productivity" />
        <Metric label="Labor rates" value={d.m.laborRates} hint={`${d.m.demoLabor} demo`} href="/admin/labor" />
        <Metric label="Sources" value={d.m.sources} href="/admin/sources" />
        <Metric label="Companies" value={platform.companies} />
        <Metric label="Users" value={platform.users} />
        <Metric label="Estimates" value={platform.estimates} />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Observations added per month" description="Industry reference observations by date added">
          <CountLine data={d.monthly} xKey="month" series={[{ key: "real", label: "Real" }, { key: "demo", label: "Demo" }]} height={260} />
        </Panel>
        <Panel title="Recent imports" actions={<Link href="/admin/imports" className="text-sm font-medium underline">New import</Link>}>
          <DataTable head={["File", "Target", "Status", "Imported", "Review", "Date"]} minWidth={520} empty={d.imports.length ? false : "No imports yet."}>
            {d.imports.map((i) => (
              <tr key={i.id}>
                <td className="max-w-48 truncate px-3 py-2">{i.fileName}</td>
                <td className="px-3 py-2 text-xs">{i.target.replace(/_/g, " ").toLowerCase()}</td>
                <td className="px-3 py-2"><Pill tone={STATUS_TONE[i.status]}>{i.status}</Pill></td>
                <td className="px-3 py-2 tabular">{i.importedRows}/{i.totalRows}</td>
                <td className="px-3 py-2 tabular">{i.reviewRows}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{date(i.createdAt)}</td>
              </tr>
            ))}
          </DataTable>
        </Panel>
      </div>
    </div>
  );
}
