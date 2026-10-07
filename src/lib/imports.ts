/**
 * Industry data imports: parse CSV / JSON / XLSX, detect and map columns,
 * validate rows. Pure functions (no database) so they can be unit tested;
 * matching against the catalog and writing happen in the admin actions.
 *
 * Nothing is silently "fixed": every row is either VALID, REVIEW (sent to the
 * Review Queue with its issues) or ERROR (skipped, reported back).
 */
import Papa from "papaparse";
import { COST_TYPES, SOURCE_TYPES, isKnownUnit, normalizeUnit } from "@/lib/engine";

export const IMPORT_TARGETS = ["COST_ITEMS", "PRICE_OBSERVATIONS", "LABOR_RATES", "PRODUCTIVITY"] as const;
export type ImportTarget = (typeof IMPORT_TARGETS)[number];
export type ImportFormat = "CSV" | "JSON" | "XLSX";

export interface FieldDef {
  key: string;
  label: string;
  required: boolean;
  kind: "text" | "number" | "unit" | "date" | "costType" | "sourceType" | "boolean";
  aliases: string[];
}

const F = (key: string, label: string, kind: FieldDef["kind"], required: boolean, aliases: string[] = []): FieldDef => ({ key, label, kind, required, aliases });

export const TARGET_FIELDS: Record<ImportTarget, FieldDef[]> = {
  COST_ITEMS: [
    F("itemCode", "Item code", "text", true, ["code", "item code", "item_code", "id", "sku code"]),
    F("name", "Name", "text", true, ["name", "item", "description", "product", "item name"]),
    F("costType", "Cost type", "costType", true, ["type", "cost type", "cost_type", "category type"]),
    F("unit", "Unit", "unit", true, ["unit", "uom", "default unit", "default_unit", "units"]),
    F("tradeKey", "Trade", "text", false, ["trade", "division", "trade key", "trade_key"]),
    F("manufacturer", "Manufacturer", "text", false, ["manufacturer", "brand", "mfr"]),
    F("manufacturerPartNumber", "Manufacturer part #", "text", false, ["mpn", "part number", "manufacturer part number", "model"]),
    F("sku", "SKU", "text", false, ["sku"]),
    F("upc", "UPC", "text", false, ["upc", "gtin", "barcode"]),
    F("productFamily", "Product family", "text", false, ["family", "product family", "product_family"]),
    F("aliases", "Aliases (separated by |)", "text", false, ["aliases", "synonyms", "also known as"]),
  ],
  PRICE_OBSERVATIONS: [
    F("itemCode", "Item code", "text", false, ["code", "item code", "item_code", "sku code"]),
    F("name", "Item name", "text", false, ["name", "item", "description", "product", "item name"]),
    F("price", "Price", "number", true, ["price", "unit price", "unit_price", "cost", "unit cost", "amount"]),
    F("unit", "Unit", "unit", true, ["unit", "uom", "per", "units"]),
    F("observedAt", "Observed date", "date", false, ["date", "observed", "observed at", "observed_at", "price date", "quote date"]),
    F("postalCode", "ZIP / postal code", "text", false, ["zip", "postal", "postal code", "zipcode", "postal_code"]),
    F("regionCode", "Region code", "text", false, ["region", "region code", "region_code", "state"]),
    F("sourceType", "Source type", "sourceType", false, ["source type", "source_type", "type of source"]),
    F("sampleCount", "Sample count", "number", false, ["samples", "sample count", "sample_count", "n"]),
  ],
  LABOR_RATES: [
    F("roleCode", "Role code", "text", false, ["code", "role code", "role_code"]),
    F("roleName", "Role name", "text", true, ["role", "trade", "role name", "classification", "name"]),
    F("baseWage", "Base wage $/hr", "number", true, ["wage", "base wage", "base_wage", "hourly", "rate"]),
    F("payrollBurdenPct", "Payroll burden %", "number", false, ["payroll", "payroll burden", "payroll %", "fica"]),
    F("workersCompPct", "Workers comp %", "number", false, ["workers comp", "wc", "workers comp %", "comp"]),
    F("benefitsPerHour", "Benefits $/hr", "number", false, ["benefits", "fringe", "benefits per hour"]),
    F("regionCode", "Region code", "text", false, ["region", "region code", "state"]),
    F("effectiveDate", "Effective date", "date", false, ["effective", "effective date", "date"]),
  ],
  PRODUCTIVITY: [
    F("activityCode", "Activity code", "text", true, ["code", "activity code", "activity_code"]),
    F("activity", "Activity", "text", true, ["activity", "task", "description", "name"]),
    F("tradeKey", "Trade", "text", true, ["trade", "trade key", "trade_key", "division"]),
    F("unit", "Unit", "unit", true, ["unit", "uom", "per"]),
    F("laborHoursPerUnit", "Labor hours per unit", "number", true, ["hours per unit", "labor hours", "hrs/unit", "hours", "labor_hours_per_unit", "mh/unit"]),
    F("crewSize", "Crew size", "number", false, ["crew", "crew size", "crew_size"]),
    F("roleCode", "Labor role code", "text", false, ["role", "role code", "labor role"]),
  ],
};

export interface ParsedTable {
  headers: string[];
  rows: string[][];
  format: ImportFormat;
}

export const MAX_IMPORT_ROWS = 5000;

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

export function detectFormat(fileName: string): ImportFormat | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "csv" || ext === "txt") return "CSV";
  if (ext === "json") return "JSON";
  if (ext === "xlsx") return "XLSX";
  return null;
}

export function parseCsv(text: string): ParsedTable {
  const res = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: "greedy" });
  const [headers = [], ...rows] = res.data;
  return { headers: headers.map((h) => cellToString(h)), rows: rows.slice(0, MAX_IMPORT_ROWS).map((r) => r.map(cellToString)), format: "CSV" };
}

export function parseJson(text: string): ParsedTable {
  const data: unknown = JSON.parse(text);
  const list = Array.isArray(data) ? data : data && typeof data === "object" && Array.isArray((data as { rows?: unknown }).rows) ? (data as { rows: unknown[] }).rows : null;
  if (!list) throw new Error("JSON must be an array of objects (or { \"rows\": [...] }).");
  const objects = list.filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r));
  const headers = [...new Set(objects.flatMap((o) => Object.keys(o)))];
  return { headers, rows: objects.slice(0, MAX_IMPORT_ROWS).map((o) => headers.map((h) => cellToString(o[h]))), format: "JSON" };
}

export function sheetToTable(sheet: unknown[][]): ParsedTable {
  const nonEmpty = sheet.filter((r) => r.some((c) => cellToString(c) !== ""));
  const [headers = [], ...rows] = nonEmpty;
  return { headers: headers.map(cellToString), rows: rows.slice(0, MAX_IMPORT_ROWS).map((r) => headers.map((_, i) => cellToString(r[i]))), format: "XLSX" };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%$#/]+/g, " ").trim();

/** Suggests a column for each target field by exact/alias match. Unmatched fields stay unmapped — never guessed. */
export function suggestMapping(headers: string[], target: ImportTarget): Record<string, number | null> {
  const normalized = headers.map(norm);
  const used = new Set<number>();
  const out: Record<string, number | null> = {};
  for (const f of TARGET_FIELDS[target]) {
    const candidates = [norm(f.key), norm(f.label), ...f.aliases.map(norm)];
    const idx = normalized.findIndex((h, i) => !used.has(i) && candidates.includes(h));
    out[f.key] = idx >= 0 ? idx : null;
    if (idx >= 0) used.add(idx);
  }
  return out;
}

export type RowStatus = "VALID" | "REVIEW" | "ERROR";

export interface ValidatedRow {
  index: number;
  values: Record<string, string | number | boolean | null>;
  status: RowStatus;
  issues: string[];
}

function parseNumber(s: string): number | null {
  const clean = s.replace(/[$,\s]/g, "").replace(/%$/, "");
  if (clean === "") return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : NaN;
}

function parseDate(s: string): string | null | "invalid" {
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "invalid";
  return d.toISOString().slice(0, 10);
}

export function validateRows(target: ImportTarget, mapping: Record<string, number | null>, rows: string[][], now = new Date()): ValidatedRow[] {
  const fields = TARGET_FIELDS[target];
  return rows.map((row, index) => {
    const values: ValidatedRow["values"] = {};
    const errors: string[] = [];
    const review: string[] = [];
    for (const f of fields) {
      const col = mapping[f.key];
      const raw = col === null || col === undefined ? "" : (row[col] ?? "").trim();
      if (!raw) {
        values[f.key] = null;
        if (f.required) errors.push(`${f.label} is missing.`);
        continue;
      }
      switch (f.kind) {
        case "number": {
          const n = parseNumber(raw);
          if (n === null) values[f.key] = null;
          else if (Number.isNaN(n)) errors.push(`${f.label} "${raw}" is not a number.`);
          else if (n < 0) errors.push(`${f.label} can't be negative.`);
          else values[f.key] = n;
          break;
        }
        case "unit": {
          const u = normalizeUnit(raw);
          values[f.key] = u;
          if (!isKnownUnit(u)) review.push(`Unit "${raw}" isn't a standard unit.`);
          break;
        }
        case "date": {
          const d = parseDate(raw);
          if (d === "invalid") errors.push(`${f.label} "${raw}" is not a date.`);
          else {
            values[f.key] = d;
            if (d && new Date(d).getTime() > now.getTime() + 86_400_000) review.push(`${f.label} is in the future.`);
          }
          break;
        }
        case "costType": {
          const v = raw.toUpperCase().replace(/[^A-Z]/g, "");
          const match = COST_TYPES.find((t) => t === v || t.startsWith(v.slice(0, 3)));
          if (!match) errors.push(`Cost type "${raw}" must be one of ${COST_TYPES.join(", ")}.`);
          else values[f.key] = match;
          break;
        }
        case "sourceType": {
          const v = raw.toUpperCase().replace(/[^A-Z]+/g, "_");
          if (!(SOURCE_TYPES as readonly string[]).includes(v)) errors.push(`Source type "${raw}" is not recognized.`);
          else values[f.key] = v;
          break;
        }
        case "boolean":
          values[f.key] = /^(1|y|yes|true)$/i.test(raw);
          break;
        default:
          values[f.key] = raw.slice(0, 500);
      }
    }
    // Target-specific rules.
    if (target === "PRICE_OBSERVATIONS") {
      if (!values.itemCode && !values.name) errors.push("Each price needs an item code or item name.");
      if (typeof values.price === "number" && values.price === 0) review.push("Price is zero.");
      if (values.sourceType === "DEMO") review.push("Row is marked as demo data.");
    }
    if (target === "LABOR_RATES" && typeof values.baseWage === "number" && (values.baseWage < 7 || values.baseWage > 250)) review.push("Wage is outside the usual $7–$250/hr range.");
    if (target === "PRODUCTIVITY" && typeof values.laborHoursPerUnit === "number" && values.laborHoursPerUnit === 0) review.push("Zero labor hours per unit.");
    const status: RowStatus = errors.length ? "ERROR" : review.length ? "REVIEW" : "VALID";
    return { index, values, status, issues: [...errors, ...review] };
  });
}

/** Flags prices far from the batch median for the same item (likely unit or typo errors). */
export function flagPriceOutliers(rows: ValidatedRow[], factor = 4): ValidatedRow[] {
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    if (r.status === "ERROR" || typeof r.values.price !== "number") continue;
    const key = `${r.values.itemCode ?? r.values.name}|${r.values.unit}`;
    groups.set(key, [...(groups.get(key) ?? []), r.values.price]);
  }
  return rows.map((r) => {
    if (r.status === "ERROR" || typeof r.values.price !== "number") return r;
    const prices = groups.get(`${r.values.itemCode ?? r.values.name}|${r.values.unit}`) ?? [];
    if (prices.length < 3) return r;
    const sorted = [...prices].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (median > 0 && (r.values.price > median * factor || r.values.price < median / factor)) {
      return { ...r, status: "REVIEW", issues: [...r.issues, `Price is far from the batch median (${median}).`] };
    }
    return r;
  });
}
