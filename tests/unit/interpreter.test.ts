import { describe, expect, it } from "vitest";
import { interpretWithKeywords } from "@/lib/ai/keyword-interpreter";
import { extractMeasurements } from "@/lib/ai/measurements";

const input = (r: ReturnType<typeof interpretWithKeywords>, code: string, key: string) =>
  r.scopes.find((s) => s.assemblyCode === code)?.inputs.find((i) => i.key === key);

describe("keyword scope interpretation", () => {
  it("roof example", () => {
    const r = interpretWithKeywords(
      "Replace 2,100 sq ft architectural shingle roof. Tear off existing roof, replace approximately six sheets of damaged decking, install synthetic underlayment, architectural shingles, drip edge, permit and dumpster.",
    );
    const codes = r.scopes.map((s) => s.assemblyCode);
    expect(codes).toEqual(expect.arrayContaining(["RF-ARCH-REPL", "RF-DRIP", "GC-PERMIT", "GC-DUMPSTER"]));
    expect(codes).not.toContain("RF-UNDERLAYMENT");
    expect(input(r, "RF-ARCH-REPL", "roof_area_sf")?.value).toBe(2100);
    expect(input(r, "RF-ARCH-REPL", "decking_sheets")?.value).toBe(6);
    // Not stated → asked for, never guessed.
    expect(input(r, "RF-ARCH-REPL", "eave_lf")?.value).toBeNull();
    expect(input(r, "RF-DRIP", "length_lf")?.source).toBe("REQUIRED");
  });

  it("fence example", () => {
    const r = interpretWithKeywords(
      "Build approximately 240 LF of six-foot white vinyl privacy fence with two gates. Remove existing wood fence and haul away.",
    );
    expect(r.scopes.map((s) => s.assemblyCode).sort()).toEqual(["FN-REMOVE", "FN-VINYL-6"]);
    expect(input(r, "FN-VINYL-6", "fence_length_lf")?.value).toBe(240);
    expect(input(r, "FN-VINYL-6", "fence_height_ft")?.value).toBe(6);
    expect(input(r, "FN-VINYL-6", "gate_count")?.value).toBe(2);
    expect(input(r, "FN-REMOVE", "fence_length_lf")?.value).toBe(240);
  });

  it("voice fence example with gate width", () => {
    const r = interpretWithKeywords(
      "We're replacing about 180 feet of wood fence with six-foot vinyl and one four-foot gate. Demo and haul-away included.",
    );
    expect(input(r, "FN-VINYL-6", "fence_length_lf")?.value).toBe(180);
    expect(input(r, "FN-VINYL-6", "gate_count")?.value).toBe(1);
    expect(input(r, "FN-VINYL-6", "gate_width_ft")?.value).toBe(4);
    expect(r.scopes.map((s) => s.assemblyCode)).not.toContain("FN-WOOD-6");
  });

  it("multi-trade bathroom example", () => {
    const r = interpretWithKeywords(
      "Remodel an 8x10 bathroom. Remove tub and install walk-in shower, new vanity, toilet, tile floor and shower walls, four recessed lights and repaint.",
    );
    expect(r.trades).toEqual(expect.arrayContaining(["demolition", "plumbing", "electrical", "tile", "drywall", "painting"]));
    expect(input(r, "DM-BATH", "floor_area_sf")?.value).toBe(80);
    expect(input(r, "TL-FLOOR", "area_sf")?.value).toBe(80);
    expect(input(r, "EL-RECESSED", "count")?.value).toBe(4);
    expect(input(r, "TL-SHOWER-WALLS", "shower_wall_sf")?.value).toBeNull();
    expect(r.questions).toContain("We need the approximate shower wall area.");
    expect(input(r, "PT-INT-WALLS", "wall_area_sf")?.source).toBe("DERIVED");
  });

  it("extracts measurements without inventing them", () => {
    expect(extractMeasurements("pour a 4\" slab").areaSf).toBeNull();
    expect(extractMeasurements("1,000 sq ft 4 inch slab").thicknessIn).toBe(4);
    expect(extractMeasurements("200 amp panel").amps).toBe(200);
    expect(extractMeasurements("12x14 kitchen").roomDims).toEqual({ length: 12, width: 14 });
  });
});
