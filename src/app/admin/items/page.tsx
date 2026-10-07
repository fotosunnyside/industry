import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { COST_TYPES } from "@/lib/engine";
import { AdminHeader, DataTable, Pager, Pill, STATUS_TONE, qs } from "../ui";

export const metadata = { title: "Products & Materials" };
const PAGE = 50;

export default async function AdminItems({ searchParams }: PageProps<"/admin/items">) {
  const user = await requirePlatformAdmin();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const q = s("q").trim().slice(0, 100);
  const type = (COST_TYPES as readonly string[]).includes(s("type")) ? s("type") : "";
  const coverage = ["none", "demo", "real"].includes(s("coverage")) ? s("coverage") : "";
  const page = Math.max(1, Number(s("page")) || 1);
  const rows = await withTenant(user.id, (tx) => tx<{ id: string; itemCode: string; name: string; costType: string; defaultUnit: string; status: string; division: string | null; aliases: number; realObs: number; demoObs: number }[]>`
    select * from (
      select i.id, i.item_code, i.name, i.cost_type, i.default_unit, i.status, d.name as division,
        (select count(*)::int from cost_item_aliases a where a.cost_item_id = i.id) as aliases,
        (select count(*)::int from pricing_observations o where o.cost_item_id = i.id and o.company_id is null and not o.is_demo and o.source_type <> 'DEMO' and o.verification_status <> 'REJECTED') as real_obs,
        (select count(*)::int from pricing_observations o where o.cost_item_id = i.id and o.company_id is null and (o.is_demo or o.source_type = 'DEMO')) as demo_obs,
        case when ${q} = '' then 0 else greatest(similarity(i.name, ${q}), word_similarity(${q}, i.name), case when i.item_code ilike ${q + "%"} then 1 else 0 end,
          (select coalesce(max(similarity(a.alias, ${q})), 0) from cost_item_aliases a where a.cost_item_id = i.id)) end as score
      from cost_items i left join catalog_divisions d on d.id = i.division_id
      where i.company_id is null and (${type} = '' or i.cost_type = ${type})
    ) x
    where (${q} = '' or x.score > 0.25)
      and (${coverage} = '' or (${coverage} = 'none' and x.real_obs = 0 and x.demo_obs = 0) or (${coverage} = 'demo' and x.real_obs = 0 and x.demo_obs > 0) or (${coverage} = 'real' and x.real_obs > 0))
    order by x.score desc, x.name limit ${PAGE + 1} offset ${(page - 1) * PAGE}`);
  const href = (patch: Record<string, string | number | null>) => qs("/admin/items", { q, type, coverage, ...patch });
  return (
    <div className="space-y-4">
      <AdminHeader
        title="Products & Materials"
        description="Shared cost items with normalized units, product metadata and aliases. Search matches names, codes and aliases with fuzzy matching."
        actions={<Button asChild variant="brand"><Link href="/admin/items/new"><Plus className="size-4" /> New item</Link></Button>}
      />
      <form className="flex flex-col gap-2 sm:flex-row">
        <input name="q" defaultValue={q} placeholder="Search name, code or alias" aria-label="Search items" className="h-10 flex-1 rounded-lg border bg-white px-3 text-sm" />
        <select name="type" defaultValue={type} aria-label="Cost type" className="h-10 rounded-lg border bg-white px-3 text-sm">
          <option value="">All types</option>
          {COST_TYPES.map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}
        </select>
        <select name="coverage" defaultValue={coverage} aria-label="Price coverage" className="h-10 rounded-lg border bg-white px-3 text-sm">
          <option value="">Any pricing</option>
          <option value="real">Has real prices</option>
          <option value="demo">Demo prices only</option>
          <option value="none">No prices</option>
        </select>
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      <DataTable head={["Item", "Type", "Unit", "Division", "Aliases", "Real obs.", "Demo obs.", "Status"]} minWidth={860} empty={rows.length ? false : "No items match."}>
        {rows.slice(0, PAGE).map((r) => (
          <tr key={r.id} className="hover:bg-steel/30">
            <td className="px-3 py-2"><Link href={`/admin/items/${r.id}`} className="font-medium text-navy hover:underline">{r.name}</Link><div className="text-xs text-muted-foreground">{r.itemCode}</div></td>
            <td className="px-3 py-2 text-xs">{r.costType.toLowerCase()}</td>
            <td className="px-3 py-2 text-xs">{r.defaultUnit}</td>
            <td className="px-3 py-2 text-xs">{r.division ?? "—"}</td>
            <td className="px-3 py-2 tabular">{r.aliases}</td>
            <td className="px-3 py-2 tabular">{r.realObs || <span className="text-amber-700">0</span>}</td>
            <td className="px-3 py-2 tabular">{r.demoObs ? <Pill tone="demo">{r.demoObs}</Pill> : 0}</td>
            <td className="px-3 py-2"><Pill tone={STATUS_TONE[r.status]}>{r.status}</Pill></td>
          </tr>
        ))}
      </DataTable>
      <Pager page={page} hasMore={rows.length > PAGE} href={(p) => href({ page: p })} />
    </div>
  );
}
