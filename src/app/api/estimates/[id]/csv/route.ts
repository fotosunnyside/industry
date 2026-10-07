import { NextResponse, type NextRequest } from "next/server";
import { getCompanyContext } from "@/lib/auth/context";
import { withTenant } from "@/lib/db";
import { computeEstimate } from "@/lib/data/estimates";
import { toCsv } from "@/lib/csv";

export async function GET(_req: NextRequest, { params }: RouteContext<"/api/estimates/[id]/csv">) {
  const ctx = await getCompanyContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const computed = await withTenant(ctx.user.id, (tx) => computeEstimate(tx, id));
  if (!computed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rows: (string | number | null)[][] = [
    ["Section", "Line", "Component", "Cost type", "Quantity", "Unit", "Unit cost", "Labor hours", "Material", "Labor", "Equipment", "Subcontractor", "Allowance", "Other", "Direct cost", "Status", "Source"],
  ];
  for (const s of computed.sections) {
    for (const a of s.assemblies) {
      for (const c of a.result.components) {
        rows.push([s.name, a.name, c.name, c.costType, c.quantity, c.unit, c.unitCost ?? (c.laborRate !== null ? c.laborRate : null), c.laborHours, c.cost.material, c.cost.labor, c.cost.equipment, c.cost.subcontractor, c.cost.allowance, c.cost.other, c.cost.direct, c.status, c.price?.sourceName ?? c.laborRateInfo?.source ?? null]);
      }
    }
    for (const i of s.items) {
      rows.push([s.name, i.description, i.description, i.costType, i.quantity ?? i.laborHours, i.unit, i.unitCost ?? i.laborRate, i.laborHours, i.cost.material, i.cost.labor, i.cost.equipment, i.cost.subcontractor, i.cost.allowance, i.cost.other, i.cost.direct, i.complete ? "COMPLETE" : "INCOMPLETE", i.priceSource]);
    }
  }
  const t = computed.totals;
  rows.push([], ["Direct cost", t.direct], ["Overhead", t.overhead], ["Profit", t.profit], ["Selling price", t.sellingPrice], ["Tax", t.tax], ["Customer price", t.customerPrice], ["Pricing method", t.pricingMethod]);
  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${computed.estimate.estimateNumber}.csv"`,
    },
  });
}
