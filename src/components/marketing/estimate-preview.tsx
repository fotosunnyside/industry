import { calculateAssembly, calculateEstimateTotals, sellingPriceForDirectCost, type AssemblySnapshot, type PricingSettings } from "@/lib/engine";
import { money } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

const demo = (unitCost: number, unit: string) => ({ status: "RESOLVED" as const, unitCost, unit, sourceType: "DEMO" as const, sourceName: "Demo data", isDemo: true });

/** The homepage preview is calculated by the real Cost Engine with clearly labeled DEMO prices. */
const ROOF: AssemblySnapshot = {
  assemblyId: "preview-roof",
  code: "RF-ARCH-REPL",
  name: "Architectural shingle roof replacement",
  version: 1,
  trade: "roofing",
  estimateUnit: "SQ",
  primaryInput: "roof_area_sf",
  inputs: [{ key: "roof_area_sf", label: "Roof area", unit: "SF", required: true }],
  derived: [{ key: "squares", label: "Squares", formula: "roof_area_sf / 100" }],
  components: [
    { key: "shingles", name: "Architectural shingles", costType: "MATERIAL", displayOrder: 1, quantityFormula: "squares * 3", unit: "BUNDLE", wastePercent: 10, roundUp: true, isOptional: false, defaultEnabled: true, price: demo(38, "BUNDLE") },
    { key: "underlayment", name: "Synthetic underlayment", costType: "MATERIAL", displayOrder: 2, quantityFormula: "roof_area_sf / 1000", unit: "ROLL", wastePercent: 10, roundUp: true, isOptional: false, defaultEnabled: true, price: demo(115, "ROLL") },
    { key: "decking", name: "Decking allowance (6 sheets)", costType: "ALLOWANCE", displayOrder: 3, quantityFormula: "6", unit: "SHEET", wastePercent: 0, isOptional: false, defaultEnabled: true, price: demo(68, "SHEET") },
    { key: "tearoff", name: "Tear-off labor", costType: "LABOR", displayOrder: 4, quantityFormula: "squares", unit: "SQ", wastePercent: 0, isOptional: false, defaultEnabled: true, productivity: { status: "RESOLVED", hoursPerUnit: 0.9, unit: "SQ", isDemo: true }, laborRate: { status: "RESOLVED", hourlyCost: 38, isDemo: true } },
    { key: "install", name: "Installation labor", costType: "LABOR", displayOrder: 5, quantityFormula: "squares", unit: "SQ", wastePercent: 0, isOptional: false, defaultEnabled: true, productivity: { status: "RESOLVED", hoursPerUnit: 1.6, unit: "SQ", isDemo: true }, laborRate: { status: "RESOLVED", hourlyCost: 38, isDemo: true } },
    { key: "dumpster", name: "Dumpster", costType: "EQUIPMENT", displayOrder: 6, quantityFormula: "1", unit: "EA", wastePercent: 0, isOptional: false, defaultEnabled: true, price: demo(475, "EA") },
  ],
  modifiers: [],
  capturedAt: "2026-01-01T00:00:00Z",
};
const SETTINGS: PricingSettings = { overheadPercent: 12, pricingMethod: "MARGIN", markupPercent: 0, marginPercent: 25, taxPercent: 0, taxBasis: "NONE" };

export function EstimatePreview() {
  const r = calculateAssembly(ROOF, { inputs: { roof_area_sf: 2100 } });
  const t = calculateEstimateTotals([{ cost: r.totals }], SETTINGS);
  return (
    <div className="rounded-2xl border bg-white shadow-[0_20px_60px_-30px_rgba(20,33,61,0.4)]">
      <div className="flex items-center justify-between border-b px-5 py-4">
        <div>
          <div className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Estimate preview</div>
          <div className="font-display text-lg font-bold text-navy">Roof replacement · 21 SQ</div>
        </div>
        <Badge className="bg-demo/10 text-demo">DEMO DATA</Badge>
      </div>
      <ul className="divide-y text-sm">
        {r.components.map((c) => (
          <li key={c.key} className="flex items-center justify-between gap-3 px-5 py-2.5">
            <div className="min-w-0">
              <div className="truncate font-medium">{c.name}</div>
              <div className="text-xs text-muted-foreground tabular">
                {c.costType === "LABOR" ? `${c.laborHours?.toFixed(1)} hr` : `${c.quantity} ${c.unit}`} · {c.costType.toLowerCase()}
              </div>
            </div>
            <div className="font-medium tabular">{money(c.cost.direct)}</div>
          </li>
        ))}
      </ul>
      <div className="space-y-1.5 border-t bg-steel/60 px-5 py-4 text-sm">
        <Row label="Direct cost" value={money(t.direct)} />
        <Row label="Overhead (12%)" value={money(t.overhead)} />
        <Row label="Profit (25% gross margin)" value={money(t.profit)} />
        <div className="flex items-end justify-between pt-2">
          <span className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Customer price</span>
          <span className="font-display text-3xl font-extrabold text-navy tabular">{money(t.customerPrice, { cents: false })}</span>
        </div>
        <p className="pt-1 text-[11px] leading-snug text-muted-foreground">
          Calculated by the Industry Cost Engine with fictional demo prices. Selling price per line: {money(sellingPriceForDirectCost(r.totals.direct, SETTINGS), { cents: false })}.
        </p>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular">{value}</span>
    </div>
  );
}
