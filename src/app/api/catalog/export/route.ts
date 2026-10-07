import { NextResponse } from "next/server";
import { getCompanyContext } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { toCsv } from "@/lib/csv";

/** Export the company's private cost layer (company costs + custom items). */
export async function GET() {
  const ctx = await getCompanyContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rows = await withTenant(ctx.user.id, (tx) => tx<{ itemCode: string; name: string; costType: string; unitCost: number | null; unit: string; vendor: string | null; notes: string | null; isCustom: boolean; updatedAt: Date | null }[]>`
    select i.item_code, i.name, i.cost_type, cc.unit_cost, coalesce(cc.unit, i.default_unit) as unit, cc.vendor, cc.notes, (i.company_id is not null) as is_custom, cc.updated_at
    from cost_items i left join company_cost_items cc on cc.cost_item_id = i.id and cc.company_id = ${ctx.company.id}
    where (i.company_id = ${ctx.company.id}) or cc.id is not null
    order by i.name`);
  const csv = toCsv([
    ["item_code", "name", "cost_type", "unit_cost", "unit", "vendor", "notes", "custom_item", "updated_at"],
    ...rows.map((r) => [r.itemCode, r.name, r.costType, r.unitCost, r.unit, r.vendor, r.notes, r.isCustom ? "yes" : "no", r.updatedAt?.toISOString() ?? ""]),
  ]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="company-costs.csv"` } });
}
