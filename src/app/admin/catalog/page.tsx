import { Button } from "@/components/ui/button";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { saveCategoryAction, saveDivisionAction } from "@/lib/actions/admin";
import { TRADES, tradeLabel } from "@/lib/trades";
import { ActionForm } from "../admin-client";
import { F, S } from "../forms";
import { AdminHeader, Panel } from "../ui";

export const metadata = { title: "Catalog Structure" };

export default async function CatalogStructure() {
  const user = await requirePlatformAdmin();
  const { divisions, categories } = await withTenant(user.id, async (tx) => ({
    divisions: await tx<{ id: string; code: string; name: string; tradeKey: string; displayOrder: number; items: number; assemblies: number }[]>`
      select d.id, d.code, d.name, d.trade_key, d.display_order,
        (select count(*)::int from cost_items i where i.division_id = d.id and i.company_id is null) as items,
        (select count(*)::int from assemblies a where a.division_id = d.id and a.company_id is null and a.is_current) as assemblies
      from catalog_divisions d order by d.display_order, d.code`,
    categories: await tx<{ id: string; divisionId: string; code: string; name: string }[]>`select id, division_id, code, name from catalog_categories order by display_order, name`,
  }));
  return (
    <div className="space-y-6">
      <AdminHeader title="Catalog Structure" description="Divisions (one per trade) and categories organize the Industry Cost Catalog. Codes are our own — not copied from any proprietary cost book." />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {divisions.map((d) => (
          <Panel key={d.id} title={`${d.code} · ${d.name}`} description={`${tradeLabel(d.tradeKey)} · ${d.items} items · ${d.assemblies} assemblies`}>
            <div className="flex flex-wrap gap-1.5">
              {categories.filter((c) => c.divisionId === d.id).map((c) => <span key={c.id} className="rounded-full border px-2 py-0.5 text-xs">{c.name}</span>)}
              {categories.every((c) => c.divisionId !== d.id) && <span className="text-xs text-muted-foreground">No categories.</span>}
            </div>
          </Panel>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Add a division">
          <ActionForm action={saveDivisionAction.bind(null, null)} success="Division added" className="grid gap-3 sm:grid-cols-2">
            <F label="Code" name="code" placeholder="23" required />
            <F label="Name" name="name" required />
            <S label="Trade" name="tradeKey" options={TRADES.map((t) => ({ value: t.key, label: t.label }))} />
            <F label="Display order" name="displayOrder" type="number" defaultValue={divisions.length + 1} />
            <F label="Description" name="description" className="sm:col-span-2" />
            <div><Button type="submit" variant="brand">Add division</Button></div>
          </ActionForm>
        </Panel>
        <Panel title="Add a category">
          <ActionForm action={saveCategoryAction} success="Category added" className="grid gap-3 sm:grid-cols-2">
            <S label="Division" name="divisionId" options={divisions.map((d) => ({ value: d.id, label: `${d.code} · ${d.name}` }))} />
            <F label="Code" name="code" placeholder="roofing-skylights" required />
            <F label="Name" name="name" required className="sm:col-span-2" />
            <div><Button type="submit" variant="brand">Add category</Button></div>
          </ActionForm>
        </Panel>
      </div>
    </div>
  );
}
