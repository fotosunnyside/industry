/**
 * BLS Occupational Employment and Wage Statistics (OEWS) parsing.
 *
 * Reads the official OEWS download files (national, state, metro or "all data";
 * .xlsx or .csv) and returns hourly wages for the construction occupations that
 * map to Industry labor roles. Pure functions — no database — so they can be tested.
 *
 * Source: https://www.bls.gov/oes/tables.htm (U.S. government work, public domain).
 */

/** Industry labor role code → Standard Occupational Classification (SOC) code. */
export const SOC_BY_ROLE: Record<string, { soc: string; title: string }> = {
  "GEN-LABORER": { soc: "47-2061", title: "Construction Laborers" },
  CARPENTER: { soc: "47-2031", title: "Carpenters" },
  ROOFER: { soc: "47-2181", title: "Roofers" },
  ELECTRICIAN: { soc: "47-2111", title: "Electricians" },
  PLUMBER: { soc: "47-2152", title: "Plumbers, Pipefitters, and Steamfitters" },
  "HVAC-TECH": { soc: "49-9021", title: "Heating, Air Conditioning, and Refrigeration Mechanics and Installers" },
  PAINTER: { soc: "47-2141", title: "Painters, Construction and Maintenance" },
  DRYWALL: { soc: "47-2081", title: "Drywall and Ceiling Tile Installers" },
  "TILE-SETTER": { soc: "47-2044", title: "Tile and Stone Setters" },
  "FLOOR-INSTALLER": { soc: "47-2042", title: "Floor Layers, Except Carpet, Wood, and Hard Tiles" },
  "CONCRETE-FINISHER": { soc: "47-2051", title: "Cement Masons and Concrete Finishers" },
  "EQUIP-OPERATOR": { soc: "47-2073", title: "Operating Engineers and Other Construction Equipment Operators" },
  "FENCE-INSTALLER": { soc: "47-4031", title: "Fence Erectors" },
  SUPERVISOR: { soc: "47-1011", title: "First-Line Supervisors of Construction Trades and Extraction Workers" },
  MASON: { soc: "47-2021", title: "Brickmasons and Blockmasons" },
  LANDSCAPER: { soc: "37-3011", title: "Landscaping and Groundskeeping Workers" },
};

const ROLE_BY_SOC = new Map(Object.entries(SOC_BY_ROLE).map(([role, v]) => [v.soc, role]));

export type OewsAreaType = "NATIONAL" | "STATE" | "METRO" | "NONMETRO";

export interface OewsWage {
  roleCode: string;
  soc: string;
  areaType: OewsAreaType;
  /** BLS area code: "99" national, 2-digit state FIPS, 5-digit CBSA for metros. */
  areaCode: string;
  areaTitle: string;
  /** Two-letter state for state rows (and the primary state of a metro). */
  state: string | null;
  employment: number | null;
  hourlyMedian: number | null;
  hourlyMean: number | null;
  hourlyP25: number | null;
  hourlyP75: number | null;
  /** True when BLS reports the wage only as "at or above" its top code. */
  topCoded: boolean;
}

export interface OewsParseResult {
  wages: OewsWage[];
  skipped: { row: number; reason: string }[];
  year: number | null;
}

const AREA_TYPES: Record<string, OewsAreaType> = { "1": "NATIONAL", "2": "STATE", "3": "STATE", "4": "METRO", "6": "NONMETRO" };

/** BLS markers: "*" / "**" not available, "#" at or above the top code. Returns null for unavailable. */
export function parseOewsNumber(raw: unknown): { value: number | null; topCoded: boolean } {
  if (raw === null || raw === undefined) return { value: null, topCoded: false };
  if (typeof raw === "number") return { value: Number.isFinite(raw) ? raw : null, topCoded: false };
  const s = String(raw).trim();
  if (s === "#") return { value: null, topCoded: true };
  if (!s || s.startsWith("*") || s === "~") return { value: null, topCoded: false };
  const n = Number(s.replace(/[$,]/g, ""));
  return { value: Number.isFinite(n) ? n : null, topCoded: false };
}

/** Finds the survey year from a file name such as "state_M2024_dl.xlsx" or "oesm24ma.zip". */
export function yearFromFileName(name: string): number | null {
  const long = name.match(/M(20\d\d)/i);
  if (long) return Number(long[1]);
  const short = name.match(/oesm(\d\d)/i);
  return short ? 2000 + Number(short[1]) : null;
}

/** Parses an OEWS table (header row + data rows). Column names are matched case-insensitively. */
export function parseOewsTable(headers: string[], rows: unknown[][], opts: { fileName?: string } = {}): OewsParseResult {
  const idx = (name: string) => headers.findIndex((h) => String(h).trim().toUpperCase() === name);
  const col = {
    area: idx("AREA"),
    areaTitle: idx("AREA_TITLE"),
    areaType: idx("AREA_TYPE"),
    state: idx("PRIM_STATE"),
    naics: idx("NAICS"),
    occ: idx("OCC_CODE"),
    emp: idx("TOT_EMP"),
    hMean: idx("H_MEAN"),
    hMedian: idx("H_MEDIAN"),
    h25: idx("H_PCT25"),
    h75: idx("H_PCT75"),
  };
  const missing = (["occ", "hMedian"] as const).filter((k) => col[k] < 0);
  if (missing.length) throw new Error(`This doesn't look like a BLS OEWS file (missing ${missing.map((m) => (m === "occ" ? "OCC_CODE" : "H_MEDIAN")).join(", ")}).`);

  const wages: OewsWage[] = [];
  const skipped: OewsParseResult["skipped"] = [];
  const cell = (r: unknown[], i: number) => (i >= 0 ? r[i] : undefined);
  rows.forEach((r, i) => {
    const soc = String(cell(r, col.occ) ?? "").trim();
    const role = ROLE_BY_SOC.get(soc);
    if (!role) return;
    // "All data" files repeat each occupation per industry; keep the cross-industry total only.
    const naics = String(cell(r, col.naics) ?? "000000").trim();
    if (naics && naics !== "000000" && naics !== "0") return;
    const typeCode = String(cell(r, col.areaType) ?? (col.area < 0 ? "1" : "")).trim();
    const areaType = AREA_TYPES[typeCode] ?? (col.areaType < 0 ? "NATIONAL" : undefined);
    if (!areaType) {
      skipped.push({ row: i + 2, reason: `Unknown AREA_TYPE "${typeCode}"` });
      return;
    }
    const median = parseOewsNumber(cell(r, col.hMedian));
    const mean = parseOewsNumber(cell(r, col.hMean));
    if (median.value === null && mean.value === null) {
      skipped.push({ row: i + 2, reason: median.topCoded ? "Wage above the BLS reporting cap" : "No hourly wage published" });
      return;
    }
    wages.push({
      roleCode: role,
      soc,
      areaType,
      areaCode: String(cell(r, col.area) ?? "99").trim() || "99",
      areaTitle: String(cell(r, col.areaTitle) ?? "U.S.").trim() || "U.S.",
      state: col.state >= 0 ? String(cell(r, col.state) ?? "").trim().toUpperCase() || null : null,
      employment: parseOewsNumber(cell(r, col.emp)).value,
      hourlyMedian: median.value,
      hourlyMean: mean.value,
      hourlyP25: parseOewsNumber(cell(r, col.h25)).value,
      hourlyP75: parseOewsNumber(cell(r, col.h75)).value,
      topCoded: median.topCoded,
    });
  });
  return { wages, skipped, year: opts.fileName ? yearFromFileName(opts.fileName) : null };
}

/**
 * Statutory employer payroll taxes included in the reference burdened rate:
 * Social Security 6.2% + Medicare 1.45%. Workers' comp, unemployment insurance and
 * benefits vary by company and state, so they are left at zero for companies to set.
 */
export const FICA_PERCENT = 7.65;

/** The wage used as the reference rate: the median, falling back to the mean. */
export function referenceWage(w: OewsWage): number {
  return (w.hourlyMedian ?? w.hourlyMean)!;
}
