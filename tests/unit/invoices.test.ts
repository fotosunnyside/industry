import { describe, expect, it } from "vitest";
import { cleanLine, lineIssues, normalizeKey, parseInvoiceCsv, totalsIssue } from "@/lib/invoices";

describe("invoice lines", () => {
  it("derives the unit price from the line total only when it isn't printed, and says so", () => {
    expect(cleanLine({ description: "OSB 7/16", sku: null, quantity: 10, unit: "sheet", unitPrice: null, extended: 151 })).toMatchObject({ unitPrice: 15.1, unit: "SHEET", derivedPrice: true });
    expect(cleanLine({ description: "OSB", sku: null, quantity: 10, unit: "EA", unitPrice: 15, extended: 151 }).derivedPrice).toBe(false);
  });

  it("flags arithmetic that doesn't add up instead of fixing it", () => {
    expect(lineIssues({ description: "Shingles", sku: null, quantity: 30, unit: "BDL", unitPrice: 36.5, extended: 1095 })).toEqual([]);
    expect(lineIssues({ description: "Shingles", sku: null, quantity: 30, unit: "BDL", unitPrice: 36.5, extended: 1200 })[0]).toMatch(/doesn't match/);
  });

  it("requires price, quantity and unit", () => {
    const issues = lineIssues({ description: "Nails", sku: null, quantity: null, unit: null, unitPrice: null, extended: null });
    expect(issues).toEqual(expect.arrayContaining(["No unit price.", "No quantity.", "No unit of measure."]));
  });

  it("checks lines against the printed subtotal", () => {
    const lines = [{ description: "a", sku: null, quantity: 2, unit: "EA", unitPrice: 10, extended: 20 }];
    expect(totalsIssue(lines, 20, 1.4, 21.4)).toBeNull();
    expect(totalsIssue(lines, 50, null, null)).toMatch(/missing or misread/);
    expect(totalsIssue(lines, null, 1.4, 21.4)).toBeNull();
  });

  it("normalizes vendor wording for remembering matches", () => {
    expect(normalizeKey("  GAF Timberline HDZ — Charcoal (BDL) ")).toBe("gaf timberline hdz charcoal bdl");
  });
});

describe("invoice CSV", () => {
  it("reads common supplier export headers and ignores total rows", () => {
    const csv = 'Item #,Description,Qty Shipped,UOM,Unit Price,Ext Price\n10233,"GAF Timberline HDZ, Charcoal",30,BDL,"$36.50","$1,095.00"\n,Subtotal,,,,"1,095.00"\n44-1,Coil nails 1-1/4,2,BX,41.00,82.00\n';
    const lines = parseInvoiceCsv(csv);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ sku: "10233", description: "GAF Timberline HDZ, Charcoal", quantity: 30, unit: "BDL", unitPrice: 36.5, extended: 1095 });
  });

  it("explains what's missing when the file isn't an invoice", () => {
    expect(() => parseInvoiceCsv("a,b\n1,2\n")).toThrow(/description column/);
  });
});
