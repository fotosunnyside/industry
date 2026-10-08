/**
 * Invoice capture — pure helpers (no database), shared by server and tests.
 *
 * Nothing here guesses a price: a line's unit price is either read from the document,
 * derived from extended ÷ quantity (and flagged), or left empty for the contractor.
 */
import { z } from "zod";
import { isKnownUnit, normalizeUnit } from "@/lib/engine";
import { parseCsv } from "@/lib/imports";

/** What the AI extractor must return. Every value it can't read stays null. */
export const InvoiceExtractionSchema = z.object({
  vendor: z.string().nullable(),
  invoiceNumber: z.string().nullable(),
  invoiceDate: z.string().nullable().describe("YYYY-MM-DD, or null if not printed"),
  subtotal: z.number().nullable(),
  tax: z.number().nullable(),
  total: z.number().nullable(),
  lines: z
    .array(
      z.object({
        description: z.string(),
        sku: z.string().nullable(),
        quantity: z.number().nullable(),
        unit: z.string().nullable().describe("Unit of measure exactly as printed, e.g. EA, BDL, SQ, LF, BAG"),
        unitPrice: z.number().nullable(),
        extended: z.number().nullable().describe("Line total as printed"),
      }),
    )
    .describe("Every purchased item line. Exclude subtotal, tax, delivery-only summary and payment lines."),
});
export type InvoiceExtraction = z.infer<typeof InvoiceExtractionSchema>;

export interface DraftLine {
  description: string;
  sku: string | null;
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  extended: number | null;
}

/** Lowercase, punctuation-free key used to remember how a vendor names an item. */
export function normalizeKey(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ").slice(0, 200);
}

const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

/** Cleans one line: normalizes the unit and fills unit price from extended ÷ qty when only those are printed. */
export function cleanLine(l: DraftLine): DraftLine & { derivedPrice: boolean } {
  const unit = l.unit ? normalizeUnit(l.unit) : null;
  let unitPrice = l.unitPrice;
  let derivedPrice = false;
  if ((unitPrice === null || unitPrice === undefined) && l.extended !== null && l.quantity) {
    unitPrice = round(l.extended / l.quantity);
    derivedPrice = true;
  }
  return { description: l.description.trim().slice(0, 500), sku: l.sku?.trim() || null, quantity: l.quantity, unit, unitPrice: unitPrice ?? null, extended: l.extended, derivedPrice };
}

/** Problems a contractor should look at before confirming. Empty means the line checks out. */
export function lineIssues(l: DraftLine): string[] {
  const issues: string[] = [];
  if (!l.description.trim()) issues.push("No description.");
  if (l.unitPrice === null) issues.push("No unit price.");
  if (l.unitPrice !== null && l.unitPrice < 0) issues.push("Negative price (credit or return).");
  if (l.quantity === null) issues.push("No quantity.");
  if (!l.unit) issues.push("No unit of measure.");
  else if (!isKnownUnit(l.unit)) issues.push(`Unit "${l.unit}" isn't a standard unit.`);
  if (l.quantity !== null && l.unitPrice !== null && l.extended !== null) {
    const expected = l.quantity * l.unitPrice;
    if (Math.abs(expected - l.extended) > Math.max(0.05, Math.abs(l.extended) * 0.02)) {
      issues.push(`Quantity × price (${expected.toFixed(2)}) doesn't match the line total (${l.extended.toFixed(2)}).`);
    }
  }
  return issues;
}

/** Compares the sum of lines with the printed subtotal (or total minus tax). */
export function totalsIssue(lines: DraftLine[], subtotal: number | null, tax: number | null, total: number | null): string | null {
  const sum = lines.reduce((a, l) => a + (l.extended ?? (l.quantity ?? 0) * (l.unitPrice ?? 0)), 0);
  const target = subtotal ?? (total !== null ? total - (tax ?? 0) : null);
  if (target === null || lines.length === 0) return null;
  if (Math.abs(sum - target) > Math.max(0.5, Math.abs(target) * 0.01)) {
    return `Lines add up to ${sum.toFixed(2)} but the invoice ${subtotal !== null ? "subtotal" : "total before tax"} is ${target.toFixed(2)}. Some lines may be missing or misread.`;
  }
  return null;
}

const ALIASES: Record<keyof DraftLine, string[]> = {
  description: ["description", "item description", "desc", "product", "item", "name", "material"],
  sku: ["sku", "item #", "item no", "item number", "part", "part #", "part number", "code", "product code", "item code"],
  quantity: ["qty", "quantity", "qty shipped", "shipped", "qty ordered", "ordered"],
  unit: ["unit", "uom", "um", "u m", "unit of measure"],
  unitPrice: ["unit price", "price", "each", "unit cost", "rate", "price each", "net price"],
  extended: ["amount", "extended", "ext price", "extended price", "line total", "total", "ext amount", "net amount"],
};

function num(s: string | undefined): number | null {
  if (s === undefined) return null;
  const clean = s.replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

/** Reads an invoice exported as CSV (many supplier portals offer this). */
export function parseInvoiceCsv(text: string): DraftLine[] {
  const t = parseCsv(text);
  const headers = t.headers.map((h) => normalizeKey(h));
  // Aliases are tried in priority order and a column is never assigned twice
  // ("Item #" is a SKU when a "Description" column exists).
  const used = new Set<number>();
  const col = (k: keyof DraftLine) => {
    for (const alias of ALIASES[k].map(normalizeKey)) {
      const i = headers.findIndex((h, idx) => !used.has(idx) && h === alias);
      if (i >= 0) {
        used.add(i);
        return i;
      }
    }
    return -1;
  };
  const description = col("description");
  const c = { description, sku: col("sku"), quantity: col("quantity"), unit: col("unit"), unitPrice: col("unitPrice"), extended: col("extended") };
  if (c.description < 0) throw new Error("Couldn't find a description column. Expected a header like Description or Item.");
  if (c.unitPrice < 0 && c.extended < 0) throw new Error("Couldn't find a price column. Expected Unit Price, Price or Amount.");
  return t.rows
    .map((r) => ({
      description: (r[c.description] ?? "").trim(),
      sku: c.sku >= 0 ? (r[c.sku] ?? "").trim() || null : null,
      quantity: c.quantity >= 0 ? num(r[c.quantity]) : null,
      unit: c.unit >= 0 ? (r[c.unit] ?? "").trim() || null : null,
      unitPrice: c.unitPrice >= 0 ? num(r[c.unitPrice]) : null,
      extended: c.extended >= 0 ? num(r[c.extended]) : null,
    }))
    .filter((l) => l.description && !/^(sub ?total|total|tax|sales tax|freight total|balance due)$/i.test(l.description))
    .slice(0, 300);
}
