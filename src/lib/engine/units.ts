/**
 * Construction unit system.
 *
 * Conversions are only provided where they are mathematically exact
 * (area ↔ area, volume ↔ volume, length ↔ length, weight ↔ weight,
 * liquid ↔ liquid, time where a fixed definition exists).
 * Packaging units (BAG, BOX, BUNDLE, SHEET, ROLL…) never convert implicitly:
 * the item's coverage must be modeled in the assembly formula instead.
 */

export type UnitDimension =
  | "count"
  | "area"
  | "length"
  | "volume"
  | "weight"
  | "liquid"
  | "time"
  | "lump"
  | "package";

export interface UnitDef {
  code: string;
  label: string;
  dimension: UnitDimension;
  /** Factor to the dimension's base unit (SF, LF, CF, LB, GAL, HR). Undefined = not convertible. */
  toBase?: number;
  system: "imperial" | "metric" | "both";
}

export const STANDARD_UNITS: UnitDef[] = [
  { code: "EA", label: "Each", dimension: "count", system: "both" },
  { code: "SF", label: "Square foot", dimension: "area", toBase: 1, system: "imperial" },
  { code: "SY", label: "Square yard", dimension: "area", toBase: 9, system: "imperial" },
  { code: "SQ", label: "Roofing square (100 SF)", dimension: "area", toBase: 100, system: "imperial" },
  { code: "LF", label: "Linear foot", dimension: "length", toBase: 1, system: "imperial" },
  { code: "CY", label: "Cubic yard", dimension: "volume", toBase: 27, system: "imperial" },
  { code: "CF", label: "Cubic foot", dimension: "volume", toBase: 1, system: "imperial" },
  { code: "HR", label: "Hour", dimension: "time", toBase: 1, system: "both" },
  { code: "DAY", label: "Day", dimension: "time", system: "both" },
  { code: "WEEK", label: "Week", dimension: "time", system: "both" },
  { code: "LS", label: "Lump sum", dimension: "lump", system: "both" },
  { code: "GAL", label: "Gallon", dimension: "liquid", toBase: 1, system: "imperial" },
  { code: "QT", label: "Quart", dimension: "liquid", toBase: 0.25, system: "imperial" },
  { code: "LB", label: "Pound", dimension: "weight", toBase: 1, system: "imperial" },
  { code: "TON", label: "Ton (2,000 lb)", dimension: "weight", toBase: 2000, system: "imperial" },
  { code: "BAG", label: "Bag", dimension: "package", system: "both" },
  { code: "BOX", label: "Box", dimension: "package", system: "both" },
  { code: "BUNDLE", label: "Bundle", dimension: "package", system: "both" },
  { code: "SHEET", label: "Sheet", dimension: "package", system: "both" },
  { code: "ROLL", label: "Roll", dimension: "package", system: "both" },
  { code: "PAIR", label: "Pair", dimension: "count", system: "both" },
  { code: "SET", label: "Set", dimension: "count", system: "both" },
  // Metric equivalents
  { code: "M", label: "Meter", dimension: "length", toBase: 3.280839895, system: "metric" },
  { code: "M2", label: "Square meter", dimension: "area", toBase: 10.763910417, system: "metric" },
  { code: "M3", label: "Cubic meter", dimension: "volume", toBase: 35.314666721, system: "metric" },
  { code: "KG", label: "Kilogram", dimension: "weight", toBase: 2.204622622, system: "metric" },
  { code: "L", label: "Liter", dimension: "liquid", toBase: 0.264172052, system: "metric" },
];

const UNIT_MAP = new Map(STANDARD_UNITS.map((u) => [u.code, u]));

/** Common spellings contractors use, normalized to unit codes. */
const ALIASES: Record<string, string> = {
  EACH: "EA",
  "SQ FT": "SF",
  SQFT: "SF",
  FT2: "SF",
  "SQ YD": "SY",
  SQUARE: "SQ",
  SQUARES: "SQ",
  "LIN FT": "LF",
  FT: "LF",
  FEET: "LF",
  "CU YD": "CY",
  YD3: "CY",
  "CU FT": "CF",
  HOUR: "HR",
  HOURS: "HR",
  HRS: "HR",
  DAYS: "DAY",
  WK: "WEEK",
  GALLON: "GAL",
  GALLONS: "GAL",
  QUART: "QT",
  LBS: "LB",
  TONS: "TON",
  SHT: "SHEET",
  SHEETS: "SHEET",
  BDL: "BUNDLE",
  BUNDLES: "BUNDLE",
  // Abbreviations printed on supplier invoices.
  BX: "BOX",
  BOXES: "BOX",
  RL: "ROLL",
  ROLLS: "ROLL",
  BG: "BAG",
  BAGS: "BAG",
  PC: "EA",
  PCS: "EA",
  PIECE: "EA",
  PIECES: "EA",
  GL: "GAL",
  "LF.": "LF",
  PR: "PAIR",
  PAIRS: "PAIR",
  SM: "M2",
  SQM: "M2",
  CM: "M3",
};

export function normalizeUnit(unit: string): string {
  const u = unit.trim().toUpperCase();
  return ALIASES[u] ?? u;
}

export function getUnit(code: string): UnitDef | undefined {
  return UNIT_MAP.get(normalizeUnit(code));
}

export function isKnownUnit(code: string): boolean {
  return UNIT_MAP.has(normalizeUnit(code));
}

/** Returns the multiplier that converts a quantity in `from` units into `to` units, or null if unsafe. */
export function conversionFactor(from: string, to: string): number | null {
  const a = normalizeUnit(from);
  const b = normalizeUnit(to);
  if (a === b) return 1;
  const ua = UNIT_MAP.get(a);
  const ub = UNIT_MAP.get(b);
  if (!ua || !ub) return null;
  if (ua.dimension !== ub.dimension) return null;
  if (ua.toBase === undefined || ub.toBase === undefined) return null;
  return ua.toBase / ub.toBase;
}

export function convertQuantity(value: number, from: string, to: string): number | null {
  const f = conversionFactor(from, to);
  return f === null ? null : value * f;
}

/**
 * Convert a unit price. A price per `from` expressed per `to`:
 * $/SQ → $/SF divides by 100.
 */
export function convertUnitPrice(price: number, from: string, to: string): number | null {
  const f = conversionFactor(to, from);
  return f === null ? null : price * f;
}

export const IMPERIAL_TO_METRIC: Record<string, string> = {
  SF: "M2",
  SY: "M2",
  SQ: "M2",
  LF: "M",
  CY: "M3",
  CF: "M3",
  LB: "KG",
  TON: "KG",
  GAL: "L",
  QT: "L",
};

/** Display helper for companies that prefer metric. Returns the original value if no safe conversion exists. */
export function toDisplayUnits(
  value: number,
  unit: string,
  system: "imperial" | "metric",
): { value: number; unit: string } {
  if (system === "imperial") return { value, unit: normalizeUnit(unit) };
  const target = IMPERIAL_TO_METRIC[normalizeUnit(unit)];
  if (!target) return { value, unit: normalizeUnit(unit) };
  const converted = convertQuantity(value, unit, target);
  return converted === null ? { value, unit } : { value: converted, unit: target };
}
