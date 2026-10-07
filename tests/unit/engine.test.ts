import { describe, expect, it } from "vitest";
import {
  calculateAssembly,
  calculateEstimateTotals,
  computeConfidence,
  computeReferenceRange,
  conversionFactor,
  convertUnitPrice,
  diffSnapshots,
  evaluateFormula,
  FormulaError,
  freezeSnapshot,
  markupToMargin,
  marginToMarkup,
  priceFromMargin,
  priceFromMarkup,
  reviewEstimate,
  selectPrice,
  validateFormula,
  validateTierOrder,
  type AssemblySnapshot,
  type PriceCandidate,
  type PricingSettings,
  DEFAULT_TIER_ORDER,
} from "@/lib/engine";
import { fenceSnapshot, price, roofSnapshot, slabSnapshot } from "./fixtures";

const settings = (s: Partial<PricingSettings> = {}): PricingSettings => ({
  overheadPercent: 0,
  pricingMethod: "MARKUP",
  markupPercent: 0,
  marginPercent: 0,
  taxPercent: 0,
  taxBasis: "NONE",
  ...s,
});

describe("formula safety", () => {
  it("evaluates arithmetic, functions and precedence", () => {
    expect(evaluateFormula("2 + 3 * 4", {})).toBe(14);
    expect(evaluateFormula("(2 + 3) * 4", {})).toBe(20);
    expect(evaluateFormula("2 ^ 3 ^ 2", {})).toBe(512);
    expect(evaluateFormula("ceil(240 / 8)", {})).toBe(30);
    expect(evaluateFormula("roundup(13, 5)", {})).toBe(15);
    expect(evaluateFormula("x > 10 ? 1 : 2", { x: 11 })).toBe(1);
    expect(evaluateFormula("max(a, b, 3)", { a: 1, b: 7 })).toBe(7);
    expect(evaluateFormula("-x + 1", { x: 4 })).toBe(-3);
  });

  it("rejects code injection and unknown identifiers", () => {
    const attacks = [
      "constructor.constructor('return process')()",
      "process.exit(1)",
      "this",
      "globalThis",
      "eval('1')",
      "require('fs')",
      "x; y",
      "`1`",
      "a[0]",
      "__proto__",
    ];
    for (const a of attacks) {
      expect(() => evaluateFormula(a, { x: 1, y: 2, a: 1 })).toThrow(FormulaError);
    }
  });

  it("does not resolve prototype properties as variables", () => {
    expect(() => evaluateFormula("toString", {})).toThrow(/Unknown variable/);
    expect(() => evaluateFormula("hasOwnProperty", {})).toThrow(/Unknown variable/);
  });

  it("reports missing measurements distinctly", () => {
    try {
      evaluateFormula("area / 100", { area: null });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(FormulaError);
      expect((e as FormulaError).kind).toBe("MISSING_VARIABLE");
      expect((e as FormulaError).variable).toBe("area");
    }
  });

  it("guards against division by zero, overly long and deeply nested input", () => {
    expect(() => evaluateFormula("1 / 0", {})).toThrow(/Division by zero/);
    expect(() => evaluateFormula("1+".repeat(300) + "1", {})).toThrow(FormulaError);
    expect(() => evaluateFormula("(".repeat(60) + "1" + ")".repeat(60), {})).toThrow(FormulaError);
  });

  it("validates variable names against an allow-list", () => {
    expect(validateFormula("area_sf / 100", ["area_sf"])).toEqual({ ok: true });
    expect(validateFormula("area / 100", ["area_sf"]).ok).toBe(false);
  });
});

describe("units", () => {
  it("converts only where mathematically exact", () => {
    expect(conversionFactor("SQ", "SF")).toBe(100);
    expect(conversionFactor("CY", "CF")).toBe(27);
    expect(conversionFactor("SY", "SF")).toBe(9);
    expect(conversionFactor("SF", "LF")).toBeNull();
    expect(conversionFactor("SHEET", "SF")).toBeNull();
    expect(conversionFactor("BUNDLE", "SQ")).toBeNull();
  });
  it("converts unit prices in the right direction", () => {
    expect(convertUnitPrice(120, "SQ", "SF")).toBeCloseTo(1.2);
    expect(convertUnitPrice(1.2, "SF", "SQ")).toBeCloseTo(120);
  });
});

describe("roof: square conversion, waste and labor", () => {
  it("2,100 SF = 21 SQ, material waste applies to material only", () => {
    const r = calculateAssembly(roofSnapshot(), { inputs: { roof_area_sf: 2100 } });
    expect(r.variables.squares).toBe(21);
    const shingles = r.components.find((c) => c.key === "shingles")!;
    expect(shingles.baseQuantity).toBe(21);
    expect(shingles.quantity).toBeCloseTo(23.1);
    expect(shingles.cost.material).toBeCloseTo(23.1 * 120);
    const labor = r.components.find((c) => c.key === "install")!;
    // Labor does NOT use material waste.
    expect(labor.quantity).toBe(21);
    expect(labor.laborHours).toBeCloseTo(31.5);
    expect(labor.cost.labor).toBeCloseTo(31.5 * 50);
    expect(r.status).toBe("COMPLETE");
  });

  it("optional decking allowance is excluded until enabled", () => {
    const r = calculateAssembly(roofSnapshot(), { inputs: { roof_area_sf: 2100 } });
    expect(r.components.find((c) => c.key === "decking")!.status).toBe("DISABLED");
    const r2 = calculateAssembly(roofSnapshot(), {
      inputs: { roof_area_sf: 2100 },
      overrides: { decking: { enabled: true, quantity: 6 } },
    });
    const d = r2.components.find((c) => c.key === "decking")!;
    expect(d.cost.allowance).toBe(270);
    expect(r2.totals.allowance).toBe(270);
  });

  it("missing measurement is reported, never zeroed silently", () => {
    const r = calculateAssembly(roofSnapshot(), { inputs: {} });
    expect(r.status).toBe("INCOMPLETE");
    expect(r.issues.some((i) => i.code === "MEASUREMENT_REQUIRED" && i.variable === "roof_area_sf")).toBe(true);
    // Only the measurement-independent dumpster is priced; measured lines are flagged, not zeroed into a "complete" total.
    expect(r.totals.direct).toBe(450);
    expect(r.components.find((c) => c.key === "shingles")!.status).toBe("INCOMPLETE");
  });

  it("missing price → PRICE REQUIRED; missing productivity → PRODUCTIVITY REQUIRED", () => {
    const s = roofSnapshot();
    s.components[0].price = { status: "PRICE_REQUIRED" };
    s.components[2].productivity = { status: "PRODUCTIVITY_REQUIRED" };
    const r = calculateAssembly(s, { inputs: { roof_area_sf: 2100 } });
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["PRICE_REQUIRED", "PRODUCTIVITY_REQUIRED"]));
    expect(r.components[0].status).toBe("INCOMPLETE");
    expect(r.components[0].cost.direct).toBe(0);
  });

  it("estimator overrides take precedence and are explained", () => {
    const r = calculateAssembly(roofSnapshot(), {
      inputs: { roof_area_sf: 2100 },
      overrides: { shingles: { unitCost: 100 }, install: { hoursPerUnit: 2, laborRate: 40 } },
    });
    expect(r.components[0].unitCost).toBe(100);
    expect(r.components[2].laborHours).toBeCloseTo(42);
    expect(r.components[2].cost.labor).toBeCloseTo(1680);
    expect(r.components[0].explanation.join(" ")).toMatch(/entered by estimator/);
  });
});

describe("modifiers", () => {
  it("pitch modifier affects labor hours only", () => {
    const base = calculateAssembly(roofSnapshot(), { inputs: { roof_area_sf: 2100 } });
    const steep = calculateAssembly(roofSnapshot(), { inputs: { roof_area_sf: 2100 }, modifierSelections: { pitch: "steep" } });
    expect(steep.components[2].laborHours).toBeCloseTo(31.5 * 1.3);
    expect(steep.totals.material).toBeCloseTo(base.totals.material);
    expect(steep.components[2].appliedModifiers[0].modifierKey).toBe("pitch");
  });

  it("complexity modifier adds waste only to targeted component", () => {
    const r = calculateAssembly(roofSnapshot(), { inputs: { roof_area_sf: 2100 }, modifierSelections: { complexity: "cut" } });
    expect(r.components[0].wastePercent).toBe(15);
    expect(r.components[0].quantity).toBeCloseTo(24.15);
    expect(r.components[1].wastePercent).toBe(10);
  });
});

describe("concrete volume", () => {
  it("1,000 SF × 4\" = 12.35 CY theoretical, waste applied afterward", () => {
    const r = calculateAssembly(slabSnapshot(), { inputs: { area_sf: 1000 } });
    expect(r.variables.volume_cy).toBeCloseTo((1000 * (4 / 12)) / 27, 6);
    expect(r.variables.volume_cy).toBeCloseTo(12.35, 2);
    const c = r.components[0];
    expect(c.baseQuantity).toBeCloseTo(12.3457, 3);
    expect(c.quantity).toBeCloseTo(12.3457 * 1.05, 3);
  });
  it("validates input range", () => {
    const r = calculateAssembly(slabSnapshot(), { inputs: { area_sf: 1000, thickness_in: 50 } });
    expect(r.status).toBe("INCOMPLETE");
  });
});

describe("fence quantities and nested assemblies", () => {
  it("240 LF with two 4' gates", () => {
    const r = calculateAssembly(fenceSnapshot(), { inputs: { fence_length_lf: 240, gate_count: 2 } });
    expect(r.variables.fence_run_lf).toBe(232);
    expect(r.variables.panels).toBe(29);
    expect(r.variables.posts).toBe(32);
    const bags = r.components.find((c) => c.key === "concrete")!;
    expect(bags.quantity).toBe(Math.ceil(64 * 1.05));
    const gates = r.components.find((c) => c.key === "gates")!;
    expect(gates.children?.totals.material).toBe(360);
    expect(gates.cost.material).toBe(720);
    expect(r.status).toBe("COMPLETE");
  });

  it("prevents circular nesting", () => {
    const s = fenceSnapshot();
    const loop: AssemblySnapshot = JSON.parse(JSON.stringify(s));
    // gate sub-assembly references the fence itself
    loop.components[3].subAssembly!.components.push({
      key: "loop",
      name: "Loop",
      costType: "MATERIAL",
      displayOrder: 9,
      quantityFormula: "1",
      unit: "EA",
      wastePercent: 0,
      isOptional: false,
      defaultEnabled: true,
      subAssembly: s,
    });
    const r = calculateAssembly(loop, { inputs: { fence_length_lf: 100, gate_count: 1 } });
    expect(r.issues.some((i) => i.code === "NESTING_LIMIT")).toBe(true);
  });
});

describe("paint coverage", () => {
  it("surface area / coverage × coats", () => {
    const paint: AssemblySnapshot = {
      ...slabSnapshot(),
      code: "PT-INT-WALL",
      inputs: [
        { key: "wall_area_sf", label: "Wall area", unit: "SF", required: true },
        { key: "coats", label: "Coats", unit: "EA", required: true, defaultValue: 2 },
        { key: "coverage_sf_per_gal", label: "Coverage", unit: "SF/GAL", required: true, defaultValue: 350 },
      ],
      derived: [],
      components: [
        {
          key: "paint",
          name: "Interior paint",
          costType: "MATERIAL",
          displayOrder: 0,
          quantityFormula: "wall_area_sf / coverage_sf_per_gal * coats",
          unit: "GAL",
          wastePercent: 0,
          isOptional: false,
          defaultEnabled: true,
          roundUp: true,
          price: price(42, "GAL"),
        },
      ],
    };
    const r = calculateAssembly(paint, { inputs: { wall_area_sf: 1400 } });
    expect(r.components[0].baseQuantity).toBe(8);
    expect(r.totals.material).toBe(336);
  });
});

describe("markup vs gross margin", () => {
  it("$10,000 at 20% markup = $12,000; at 20% margin = $12,500", () => {
    expect(priceFromMarkup(10000, 20)).toBe(12000);
    expect(priceFromMargin(10000, 20)).toBe(12500);
    expect(markupToMargin(25)).toBeCloseTo(20);
    expect(marginToMarkup(20)).toBeCloseTo(25);
  });

  it("estimate totals: overhead, markup, margin and tax", () => {
    const line = { cost: { material: 4000, labor: 5000, equipment: 500, subcontractor: 500, allowance: 0, other: 0, direct: 10000, laborHours: 100 } };
    const markup = calculateEstimateTotals([line], settings({ pricingMethod: "MARKUP", markupPercent: 20 }));
    expect(markup.sellingPrice).toBe(12000);
    expect(markup.profit).toBe(2000);
    expect(markup.grossMarginPercent).toBeCloseTo(16.67, 2);

    const margin = calculateEstimateTotals([line], settings({ pricingMethod: "MARGIN", marginPercent: 20 }));
    expect(margin.sellingPrice).toBe(12500);
    expect(margin.grossMarginPercent).toBe(20);

    const oh = calculateEstimateTotals([line], settings({ overheadPercent: 10, pricingMethod: "MARKUP", markupPercent: 10 }));
    expect(oh.overhead).toBe(1000);
    expect(oh.costWithOverhead).toBe(11000);
    expect(oh.sellingPrice).toBe(12100);

    const taxed = calculateEstimateTotals([line], settings({ markupPercent: 20, taxPercent: 7, taxBasis: "SELLING_PRICE" }));
    expect(taxed.tax).toBe(840);
    expect(taxed.customerPrice).toBe(12840);

    const matTax = calculateEstimateTotals([line], settings({ markupPercent: 20, taxPercent: 7, taxBasis: "MATERIALS" }));
    expect(matTax.tax).toBe(280);
  });

  it("rejects impossible margins", () => {
    expect(() => priceFromMargin(100, 100)).toThrow();
  });
});

describe("price selection", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const base = (o: Partial<PriceCandidate>): PriceCandidate => ({
    id: Math.random().toString(36),
    kind: "OBSERVATION",
    price: 15,
    unit: "SHEET",
    sourceType: "SUPPLIER",
    sourceName: "x",
    companyOwned: false,
    observedAt: "2026-05-01T00:00:00Z",
    verified: true,
    isDemo: false,
    ...o,
  });

  it("company cost beats every reference price, regardless of score", () => {
    const sel = selectPrice(
      [
        base({ id: "ref", price: 15.21, sourceType: "INDUSTRY_REFERENCE", sourceName: "Industry reference", sampleCount: 100 }),
        base({ id: "co", kind: "COMPANY_SAVED", price: 14.37, sourceType: "COMPANY_ENTERED", companyOwned: true, observedAt: "2025-01-01T00:00:00Z", verified: false }),
        base({ id: "retail", price: 17.98, sourceType: "RETAIL_REFERENCE", postalCode: "33602" }),
      ],
      { now, targetUnit: "SHEET", postalCode: "33601" },
    );
    expect(sel.selected?.id).toBe("co");
    expect(sel.resolution.unitCost).toBe(14.37);
    expect(sel.alternatives.map((a) => a.id)).toEqual(expect.arrayContaining(["ref", "retail"]));
  });

  it("follows the full preference hierarchy", () => {
    const cands = [
      base({ id: "demo", isDemo: true, sourceType: "DEMO" }),
      base({ id: "national", sourceType: "PUBLIC_DATA" }),
      base({ id: "regional", sourceType: "SUPPLIER", regionId: "r1" }),
      base({ id: "local", sourceType: "SUPPLIER", postalCode: "33605", verified: true }),
      base({ id: "supplier", sourceType: "SUPPLIER", companyOwned: true }),
      base({ id: "saved", kind: "COMPANY_SAVED", sourceType: "COMPANY_ENTERED", companyOwned: true }),
      base({ id: "invoice", sourceType: "INVOICE", companyOwned: true }),
      base({ id: "override", kind: "PROJECT_OVERRIDE", sourceType: "COMPANY_ENTERED", companyOwned: true }),
    ];
    const ctx = { now, targetUnit: "SHEET", postalCode: "33601", regionId: "r1" };
    const order = ["override", "invoice", "saved", "supplier", "local", "regional", "national", "demo"];
    for (let i = 0; i < order.length; i++) {
      const remaining = cands.filter((c) => order.slice(i).includes(c.id));
      expect(selectPrice(remaining, ctx).selected?.id).toBe(order[i]);
    }
  });

  it("excludes expired, stale-supplier, unconvertible and disabled-demo candidates", () => {
    const sel = selectPrice(
      [
        base({ id: "expired", expirationDate: "2026-01-01T00:00:00Z" }),
        base({ id: "old", companyOwned: true, observedAt: "2024-01-01T00:00:00Z" }),
        base({ id: "unit", unit: "SF" }),
        base({ id: "demo", isDemo: true, sourceType: "DEMO" }),
      ],
      { now, targetUnit: "SHEET", allowDemo: false },
    );
    expect(sel.selected).toBeNull();
    expect(sel.resolution.status).toBe("PRICE_REQUIRED");
  });

  it("converts compatible units", () => {
    const sel = selectPrice([base({ unit: "SQ", price: 120 })], { now, targetUnit: "SF" });
    expect(sel.resolution.unitCost).toBeCloseTo(1.2);
  });

  it("refuses tier orders that let references outrank company costs", () => {
    expect(validateTierOrder(DEFAULT_TIER_ORDER)).toBeNull();
    const bad = [...DEFAULT_TIER_ORDER];
    [bad[2], bad[5]] = [bad[5], bad[2]];
    expect(validateTierOrder(bad)).toMatch(/Company costs/);
  });
});

describe("confidence", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("is INSUFFICIENT_DATA with only demo data", () => {
    const c = computeConfidence([{ price: 10, sourceType: "DEMO", observedAt: now, verified: true, isDemo: true, geography: "POSTAL" }], now);
    expect(c.level).toBe("INSUFFICIENT_DATA");
    expect(c.sampleCount).toBe(0);
  });
  it("is LIMITED with few samples, HIGH with many recent verified local ones", () => {
    const one = computeConfidence([{ price: 10, sourceType: "INVOICE", observedAt: now, verified: true, isDemo: false, geography: "POSTAL" }], now);
    expect(one.level).toBe("LIMITED");
    const many = computeConfidence(
      Array.from({ length: 12 }, (_, i) => ({ price: 10 + (i % 3) * 0.2, sourceType: "SUPPLIER" as const, observedAt: now, verified: true, isDemo: false, geography: "POSTAL" as const })),
      now,
    );
    expect(many.level).toBe("HIGH");
    expect(many.sampleCount).toBe(12);
  });
});

describe("reference range", () => {
  it("returns INSUFFICIENT_DATA rather than fabricating a range", () => {
    const r = computeReferenceRange(
      [{ key: "a", name: "A", costType: "MATERIAL", quantity: 10, currentDirectCost: 100, observationPrices: [10, 11] }],
      settings({ markupPercent: 20 }),
    );
    expect(r.status).toBe("INSUFFICIENT_DATA");
    expect(r.lowSellingPrice).toBeNull();
  });
  it("computes a percentile range when coverage is sufficient", () => {
    const r = computeReferenceRange(
      [
        { key: "a", name: "A", costType: "MATERIAL", quantity: 10, currentDirectCost: 100, observationPrices: [9, 10, 11, 12] },
        { key: "l", name: "Labor", costType: "LABOR", quantity: 1, currentDirectCost: 50, observationPrices: [] },
      ],
      settings({ markupPercent: 0 }),
    );
    expect(r.status).toBe("OK");
    expect(r.lowDirect).toBeCloseTo(50 + 10 * 9.75);
    expect(r.highDirect).toBeCloseTo(50 + 10 * 11.25);
  });
});

describe("snapshots", () => {
  it("frozen snapshots cannot be mutated and diffs show catalog changes", () => {
    const before = freezeSnapshot(roofSnapshot());
    expect(() => {
      (before.components[0] as { wastePercent: number }).wastePercent = 99;
    }).toThrow();
    const after = roofSnapshot();
    after.version = 4;
    after.components[0].wastePercent = 12;
    after.components[0].price = price(130, "SQ");
    after.components.push({ ...after.components[4], key: "permit", name: "Permit" });
    const d = diffSnapshots(before, after);
    expect(d.map((c) => c.kind)).toEqual(expect.arrayContaining(["VERSION", "WASTE", "PRICE", "COMPONENT_ADDED"]));
  });

  it("recalculating from a stored snapshot is unaffected by later catalog edits", () => {
    const stored = JSON.parse(JSON.stringify(roofSnapshot())) as AssemblySnapshot;
    const catalog = roofSnapshot();
    const r1 = calculateAssembly(stored, { inputs: { roof_area_sf: 2100 } });
    catalog.components[0].price = price(999, "SQ"); // master assembly changes
    const r2 = calculateAssembly(stored, { inputs: { roof_area_sf: 2100 } });
    expect(r2.totals.direct).toBe(r1.totals.direct);
  });
});

describe("review my estimate", () => {
  it("suggests related items, never ones already present or dismissed", () => {
    const s = reviewEstimate({
      assemblyCodes: ["RF-ARCH-REPL", "GC-DUMPSTER"],
      trades: ["roofing"],
      rules: [
        { id: "1", triggerAssemblyCodes: ["RF-ARCH-REPL"], triggerTrades: [], suggestAssemblyCode: "RF-DRIP", suggestLabel: "Drip edge", reason: "Roof replacements usually replace drip edge" },
        { id: "2", triggerAssemblyCodes: [], triggerTrades: ["roofing"], suggestAssemblyCode: "GC-PERMIT", suggestLabel: "Permit", reason: "Re-roofs often require a permit" },
        { id: "3", triggerAssemblyCodes: ["RF-ARCH-REPL"], triggerTrades: [], suggestAssemblyCode: "GC-DUMPSTER", suggestLabel: "Dumpster", reason: "x" },
        { id: "4", triggerAssemblyCodes: ["RF-ARCH-REPL"], triggerTrades: [], suggestAssemblyCode: "RF-VENT", suggestLabel: "Ridge vent", reason: "x" },
      ],
      templates: [],
      decided: ["RF-VENT"],
      assemblyNames: {},
    });
    expect(s.map((x) => x.assemblyCode).sort()).toEqual(["GC-PERMIT", "RF-DRIP"]);
  });
});
