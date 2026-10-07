/** Construction divisions / trades used throughout the catalog. New divisions are data, not schema. */
export interface TradeDef {
  key: string;
  label: string;
  divisionCode: string;
  order: number;
}

export const TRADES: TradeDef[] = [
  { key: "general", label: "General Conditions", divisionCode: "01", order: 1 },
  { key: "demolition", label: "Demolition", divisionCode: "02", order: 2 },
  { key: "sitework", label: "Sitework", divisionCode: "03", order: 3 },
  { key: "concrete", label: "Concrete", divisionCode: "04", order: 4 },
  { key: "masonry", label: "Masonry", divisionCode: "05", order: 5 },
  { key: "carpentry", label: "Carpentry / Framing", divisionCode: "06", order: 6 },
  { key: "roofing", label: "Roofing", divisionCode: "07", order: 7 },
  { key: "waterproofing", label: "Waterproofing", divisionCode: "08", order: 8 },
  { key: "windows_doors", label: "Windows & Doors", divisionCode: "09", order: 9 },
  { key: "insulation", label: "Insulation", divisionCode: "10", order: 10 },
  { key: "drywall", label: "Drywall", divisionCode: "11", order: 11 },
  { key: "painting", label: "Painting", divisionCode: "12", order: 12 },
  { key: "flooring", label: "Flooring", divisionCode: "13", order: 13 },
  { key: "cabinetry", label: "Cabinetry", divisionCode: "14", order: 14 },
  { key: "countertops", label: "Countertops", divisionCode: "15", order: 15 },
  { key: "tile", label: "Tile", divisionCode: "16", order: 16 },
  { key: "plumbing", label: "Plumbing", divisionCode: "17", order: 17 },
  { key: "hvac", label: "HVAC", divisionCode: "18", order: 18 },
  { key: "electrical", label: "Electrical", divisionCode: "19", order: 19 },
  { key: "fencing", label: "Fencing", divisionCode: "20", order: 20 },
  { key: "exterior", label: "Exterior Improvements", divisionCode: "21", order: 21 },
  { key: "landscaping", label: "Landscaping", divisionCode: "22", order: 22 },
];

const BY_KEY = new Map(TRADES.map((t) => [t.key, t]));

export function tradeLabel(key: string): string {
  return BY_KEY.get(key)?.label ?? key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function tradeOrder(key: string): number {
  return BY_KEY.get(key)?.order ?? 99;
}

/** Onboarding "What type of work do you estimate?" options → catalog trades they prioritize. */
export const WORK_TYPES: { key: string; label: string; trades: string[] }[] = [
  { key: "general_contracting", label: "General Contracting", trades: ["general", "demolition", "carpentry", "drywall", "painting"] },
  { key: "remodeling", label: "Remodeling", trades: ["demolition", "carpentry", "drywall", "tile", "flooring", "plumbing", "electrical", "painting", "cabinetry"] },
  { key: "roofing", label: "Roofing", trades: ["roofing"] },
  { key: "concrete", label: "Concrete", trades: ["concrete"] },
  { key: "painting", label: "Painting", trades: ["painting"] },
  { key: "drywall", label: "Drywall", trades: ["drywall"] },
  { key: "flooring", label: "Flooring", trades: ["flooring"] },
  { key: "tile", label: "Tile", trades: ["tile"] },
  { key: "fencing", label: "Fencing", trades: ["fencing"] },
  { key: "windows_doors", label: "Windows & Doors", trades: ["windows_doors"] },
  { key: "carpentry", label: "Carpentry", trades: ["carpentry"] },
  { key: "electrical", label: "Electrical", trades: ["electrical"] },
  { key: "plumbing", label: "Plumbing", trades: ["plumbing"] },
  { key: "hvac", label: "HVAC", trades: ["hvac"] },
  { key: "masonry", label: "Masonry", trades: ["masonry"] },
  { key: "sitework", label: "Sitework", trades: ["sitework"] },
  { key: "demolition", label: "Demolition", trades: ["demolition"] },
  { key: "landscaping", label: "Landscaping", trades: ["landscaping", "exterior"] },
  { key: "other", label: "Other Construction", trades: [] },
];

export function tradesForWorkTypes(workTypes: string[]): string[] {
  const out = new Set<string>();
  for (const w of workTypes) for (const t of WORK_TYPES.find((x) => x.key === w)?.trades ?? []) out.add(t);
  return [...out];
}
