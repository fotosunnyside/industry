import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { AdminHeader, Panel } from "../../ui";
import { ItemForm } from "../item-forms";

export const metadata = { title: "New item" };

export default async function NewItem() {
  const user = await requirePlatformAdmin();
  const divisions = await withTenant(user.id, (tx) => tx<{ id: string; name: string; code: string }[]>`select id, name, code from catalog_divisions order by display_order, code`);
  return (
    <div className="space-y-4">
      <div className="text-sm"><Link href="/admin/items" className="text-muted-foreground hover:underline">← Products & Materials</Link></div>
      <AdminHeader title="New product / material" description="Add the item first, then record price observations with their sources." />
      <Panel>
        <ItemForm id={null} divisions={divisions} values={{ itemCode: "", name: "", description: null, costType: "MATERIAL", defaultUnit: "EA", divisionId: null, manufacturer: null, manufacturerPartNumber: null, sku: null, upc: null, productFamily: null, material: null, dimensions: null, status: "ACTIVE" }} />
      </Panel>
    </div>
  );
}
