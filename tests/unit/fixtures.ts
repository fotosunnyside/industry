import type { AssemblySnapshot, ComponentSnapshot, PriceResolution } from "@/lib/engine";

export const price = (unitCost: number, unit: string, extra: Partial<PriceResolution> = {}): PriceResolution => ({
  status: "RESOLVED",
  unitCost,
  unit,
  sourceType: "COMPANY_ENTERED",
  sourceName: "Company cost",
  tier: "COMPANY_SAVED",
  ...extra,
});

const comp = (c: Partial<ComponentSnapshot> & Pick<ComponentSnapshot, "key" | "name" | "costType" | "quantityFormula" | "unit">, i = 0): ComponentSnapshot => ({
  displayOrder: i,
  wastePercent: 0,
  isOptional: false,
  defaultEnabled: true,
  ...c,
});

export function roofSnapshot(): AssemblySnapshot {
  return {
    assemblyId: "roof-1",
    code: "RF-ARCH-REPL",
    name: "Architectural shingle roof replacement",
    version: 3,
    trade: "roofing",
    estimateUnit: "SQ",
    primaryInput: "roof_area_sf",
    inputs: [{ key: "roof_area_sf", label: "Roof area", unit: "SF", required: true }],
    derived: [{ key: "squares", label: "Roof squares", formula: "roof_area_sf / 100", unit: "SQ" }],
    components: [
      comp({ key: "shingles", name: "Architectural shingles", costType: "MATERIAL", quantityFormula: "squares", unit: "SQ", wastePercent: 10, price: price(120, "SQ") }, 1),
      comp({ key: "underlayment", name: "Synthetic underlayment", costType: "MATERIAL", quantityFormula: "roof_area_sf", unit: "SF", wastePercent: 10, price: price(0.12, "SF") }, 2),
      comp({
        key: "install",
        name: "Shingle installation labor",
        costType: "LABOR",
        quantityFormula: "squares",
        unit: "SQ",
        productivity: { status: "RESOLVED", hoursPerUnit: 1.5, unit: "SQ", source: "COMPANY" },
        laborRate: { status: "RESOLVED", hourlyCost: 50, roleName: "Roofer", source: "COMPANY" },
      }, 3),
      comp({ key: "decking", name: "Decking replacement allowance", costType: "ALLOWANCE", quantityFormula: "0", unit: "SHEET", isOptional: true, defaultEnabled: false, price: price(45, "SHEET") }, 4),
      comp({ key: "dumpster", name: "Dumpster", costType: "EQUIPMENT", quantityFormula: "1", unit: "EA", price: price(450, "EA") }, 5),
    ],
    modifiers: [
      {
        key: "pitch",
        label: "Roof pitch",
        options: [
          { key: "walkable", label: "Walkable (≤6/12)", isDefault: true, effects: [] },
          { key: "steep", label: "Steep (8/12–10/12)", effects: [{ target: "LABOR_HOURS", operation: "MULTIPLY", value: 1.3 }] },
        ],
      },
      {
        key: "complexity",
        label: "Complexity",
        options: [
          { key: "simple", label: "Simple gable", isDefault: true, effects: [] },
          { key: "cut", label: "Cut-up / hips & valleys", effects: [{ target: "WASTE_PERCENT", operation: "ADD", value: 5, componentKeys: ["shingles"] }] },
        ],
      },
    ],
    capturedAt: "2026-01-01T00:00:00Z",
  };
}

export function slabSnapshot(): AssemblySnapshot {
  return {
    assemblyId: "slab-1",
    code: "CN-SLAB-4",
    name: '4" concrete slab',
    version: 1,
    trade: "concrete",
    estimateUnit: "SF",
    primaryInput: "area_sf",
    inputs: [
      { key: "area_sf", label: "Slab area", unit: "SF", required: true },
      { key: "thickness_in", label: "Thickness", unit: "IN", required: true, defaultValue: 4, min: 2, max: 24 },
    ],
    derived: [{ key: "volume_cy", label: "Theoretical volume", formula: "area_sf * (thickness_in / 12) / 27", unit: "CY" }],
    components: [
      comp({ key: "concrete", name: "Ready-mix concrete", costType: "MATERIAL", quantityFormula: "volume_cy", unit: "CY", wastePercent: 5, price: price(165, "CY") }),
    ],
    modifiers: [],
    capturedAt: "2026-01-01T00:00:00Z",
  };
}

export function gateSnapshot(): AssemblySnapshot {
  return {
    assemblyId: "gate-1",
    code: "FN-GATE-SGL",
    name: "Single walk gate",
    version: 1,
    trade: "fencing",
    estimateUnit: "EA",
    primaryInput: "gate_width_ft",
    inputs: [{ key: "gate_width_ft", label: "Gate width", unit: "FT", required: true, defaultValue: 4 }],
    derived: [],
    components: [
      comp({ key: "gate", name: "Vinyl gate kit", costType: "MATERIAL", quantityFormula: "1", unit: "EA", price: price(300, "EA") }),
      comp({ key: "hw", name: "Gate hardware", costType: "MATERIAL", quantityFormula: "1", unit: "SET", price: price(60, "SET") }),
    ],
    modifiers: [],
    capturedAt: "2026-01-01T00:00:00Z",
  };
}

export function fenceSnapshot(): AssemblySnapshot {
  return {
    assemblyId: "fence-1",
    code: "FN-VINYL-6",
    name: "6' vinyl privacy fence",
    version: 1,
    trade: "fencing",
    estimateUnit: "LF",
    primaryInput: "fence_length_lf",
    inputs: [
      { key: "fence_length_lf", label: "Fence length", unit: "LF", required: true },
      { key: "gate_count", label: "Gate count", unit: "EA", required: true, defaultValue: 0 },
      { key: "gate_width_ft", label: "Gate width", unit: "FT", required: true, defaultValue: 4 },
      { key: "panel_width_ft", label: "Panel width", unit: "FT", required: true, defaultValue: 8 },
    ],
    derived: [
      { key: "fence_run_lf", label: "Fence run excluding gates", formula: "max(fence_length_lf - gate_count * gate_width_ft, 0)" },
      { key: "panels", label: "Panels", formula: "ceil(fence_run_lf / panel_width_ft)" },
      { key: "posts", label: "Line/end posts", formula: "panels + 1 + gate_count" },
    ],
    components: [
      comp({ key: "panels", name: "6' vinyl privacy panel", costType: "MATERIAL", quantityFormula: "panels", unit: "EA", price: price(95, "EA") }),
      comp({ key: "posts", name: "Vinyl post", costType: "MATERIAL", quantityFormula: "posts", unit: "EA", price: price(38, "EA") }),
      comp({ key: "concrete", name: "Post concrete (50 lb bag)", costType: "MATERIAL", quantityFormula: "posts * 2", unit: "BAG", wastePercent: 5, roundUp: true, price: price(6.5, "BAG") }),
      comp({ key: "gates", name: "Gates", costType: "MATERIAL", quantityFormula: "gate_count", unit: "EA", subAssembly: gateSnapshot(), subAssemblyInputs: { gate_width_ft: "gate_width_ft" } }),
    ],
    modifiers: [],
    capturedAt: "2026-01-01T00:00:00Z",
  };
}
