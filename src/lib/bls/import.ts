import "server-only";
import { unzipSync } from "fflate";
import readXlsx from "read-excel-file/node";
import type { Tx } from "@/lib/db";
import { parseCsv } from "@/lib/imports";
import { FICA_PERCENT, parseOewsTable, referenceWage, SOC_BY_ROLE, yearFromFileName, type OewsParseResult, type OewsWage } from "./oews";

export const BLS_OEWS_URL = "https://www.bls.gov/oes/tables.htm";

/** Reads an OEWS download: .xlsx, .csv, or the .zip BLS publishes (the data sheet inside is used). */
export async function readOewsFile(data: Buffer, fileName: string): Promise<OewsParseResult> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".zip")) {
    const entries = unzipSync(new Uint8Array(data), { filter: (f) => /\.(xlsx|csv)$/i.test(f.name) && !/field_descriptions|readme/i.test(f.name) });
    const [name, bytes] = Object.entries(entries).sort((a, b) => b[1].length - a[1].length)[0] ?? [];
    if (!name) throw new Error("The zip file has no .xlsx or .csv data file.");
    const inner = await readOewsFile(Buffer.from(bytes!), name);
    return { ...inner, year: inner.year ?? yearFromFileName(fileName) };
  }
  if (lower.endsWith(".csv")) {
    const t = parseCsv(data.toString("utf8"));
    return parseOewsTable(t.headers, t.rows, { fileName });
  }
  if (lower.endsWith(".xlsx")) {
    if (data.subarray(0, 2).toString("latin1") !== "PK") throw new Error("Not a valid .xlsx file.");
    const sheets = await readXlsx(data);
    // The data sheet is the one with OCC_CODE in its header row.
    const sheet = sheets.find((s) => (s.data[0] ?? []).some((c) => String(c ?? "").toUpperCase() === "OCC_CODE")) ?? sheets[0];
    const [headers = [], ...rows] = sheet?.data ?? [];
    return parseOewsTable(headers.map((h) => String(h ?? "")), rows as unknown[][], { fileName });
  }
  throw new Error("Use the BLS OEWS .zip, .xlsx or .csv file.");
}

export interface OewsImportSummary {
  year: number;
  sourceId: string;
  inserted: number;
  alreadyPresent: number;
  regionsCreated: number;
  byAreaType: Record<string, number>;
  skipped: number;
}

function regionFor(w: OewsWage): { code: string; name: string; kind: "NATIONAL" | "STATE" | "METRO" | "CUSTOM" } {
  switch (w.areaType) {
    case "NATIONAL":
      return { code: "US", name: "United States (national)", kind: "NATIONAL" };
    case "STATE":
      return { code: `US-${w.state ?? w.areaCode}`, name: w.areaTitle, kind: "STATE" };
    case "METRO":
      return { code: `MSA-${w.areaCode}`, name: w.areaTitle, kind: "METRO" };
    default:
      return { code: `NONMETRO-${w.areaCode}`, name: w.areaTitle, kind: "CUSTOM" };
  }
}

const money = (n: number | null) => (n === null ? "n/a" : `$${n.toFixed(2)}`);

/**
 * Writes OEWS wages as Industry reference labor rates (append-only; re-importing the
 * same year is a no-op). Base wage = BLS hourly median; burden = employer FICA only.
 */
export async function importOewsWages(tx: Tx, parsed: OewsParseResult, opts: { userId: string | null; fileName: string; year?: number | null; format: "CSV" | "XLSX" | "MANUAL" }): Promise<OewsImportSummary> {
  const year = opts.year ?? parsed.year;
  if (!year || year < 2000 || year > 2100) throw new Error("Couldn't tell the survey year from the file name. Enter the year (e.g. 2024).");
  if (parsed.wages.length === 0) throw new Error("No construction occupations found in this file.");
  const effectiveDate = `${year}-05-12`; // OEWS reference period: May of the survey year.

  const sourceName = `BLS Occupational Employment and Wage Statistics, May ${year}`;
  let [source] = await tx<{ id: string }[]>`select id from pricing_sources where company_id is null and name = ${sourceName}`;
  if (!source) {
    [source] = await tx<{ id: string }[]>`
      insert into pricing_sources (name, source_type, source_url, publisher, publication_date, effective_date, retrieved_at, license_notes, verification_status, is_demo, notes, created_by)
      values (${sourceName}, 'PUBLIC_DATA', ${BLS_OEWS_URL}, 'U.S. Bureau of Labor Statistics', null, ${effectiveDate}, now(),
        'Public domain (U.S. government work). Cite: U.S. Bureau of Labor Statistics, OEWS.', 'VERIFIED', false,
        'Hourly median wages by occupation and area. Wages only: burden added by Industry is employer FICA (7.65%).', ${opts.userId})
      returning id`;
  }

  const roles = await tx<{ id: string; code: string }[]>`select id, code from labor_roles where company_id is null and code = any(${Object.keys(SOC_BY_ROLE)})`;
  const roleIds = new Map(roles.map((r) => [r.code, r.id]));

  // Regions: reuse existing ones (states seeded with ZIP prefixes), create the rest.
  const wanted = new Map<string, ReturnType<typeof regionFor>>();
  for (const w of parsed.wages) wanted.set(regionFor(w).code, regionFor(w));
  const existing = await tx<{ id: string; code: string }[]>`select id, code from regions where code = any(${[...wanted.keys()]})`;
  const regionIds = new Map(existing.map((r) => [r.code, r.id]));
  let regionsCreated = 0;
  for (const r of wanted.values()) {
    if (regionIds.has(r.code)) continue;
    const [row] = await tx<{ id: string }[]>`insert into regions (code, name, kind) values (${r.code}, ${r.name}, ${r.kind}) returning id`;
    regionIds.set(r.code, row.id);
    regionsCreated++;
  }

  const present = await tx<{ laborRoleId: string; regionId: string | null }[]>`
    select labor_role_id, region_id from labor_rates where source_id = ${source.id} and effective_date = ${effectiveDate}`;
  const seen = new Set(present.map((p) => `${p.laborRoleId}|${p.regionId}`));

  const rows: Record<string, unknown>[] = [];
  const byAreaType: Record<string, number> = {};
  let alreadyPresent = 0;
  for (const w of parsed.wages) {
    const roleId = roleIds.get(w.roleCode);
    const regionId = regionIds.get(regionFor(w).code) ?? null;
    if (!roleId) continue;
    const key = `${roleId}|${regionId}`;
    if (seen.has(key)) {
      alreadyPresent++;
      continue;
    }
    seen.add(key);
    byAreaType[w.areaType] = (byAreaType[w.areaType] ?? 0) + 1;
    rows.push({
      labor_role_id: roleId,
      region_id: regionId,
      base_wage: Math.round(referenceWage(w) * 100) / 100,
      payroll_burden_pct: FICA_PERCENT,
      workers_comp_pct: 0,
      benefits_per_hour: 0,
      other_burden_pct: 0,
      source_id: source.id,
      source_type: "PUBLIC_DATA",
      is_demo: false,
      effective_date: effectiveDate,
      notes:
        `BLS OEWS May ${year} · SOC ${w.soc} ${SOC_BY_ROLE[w.roleCode].title} · ${w.areaTitle} · ` +
        `${w.hourlyMedian !== null ? "median" : "mean"} ${money(referenceWage(w))}/hr (P25 ${money(w.hourlyP25)}, P75 ${money(w.hourlyP75)}, mean ${money(w.hourlyMean)})` +
        `${w.employment ? ` · ${Math.round(w.employment).toLocaleString("en-US")} employed` : ""}. ` +
        `Burden includes employer FICA only; add workers' comp, unemployment insurance and benefits.`,
    });
  }
  for (let i = 0; i < rows.length; i += 500) {
    await tx`insert into labor_rates ${tx(rows.slice(i, i + 500) as never[])}`;
  }
  await tx`insert into data_imports (uploaded_by, file_name, format, target, source_id, status, total_rows, valid_rows, imported_rows, review_rows, completed_at)
    values (${opts.userId}, ${opts.fileName.slice(0, 200)}, ${opts.format}, 'LABOR_RATES', ${source.id}, 'IMPORTED', ${parsed.wages.length + parsed.skipped.length},
      ${parsed.wages.length}, ${rows.length}, 0, now())`;
  return { year, sourceId: source.id, inserted: rows.length, alreadyPresent, regionsCreated, byAreaType, skipped: parsed.skipped.length };
}
